import zoneinfo
import random
import json
from datetime import datetime, date, time, timedelta, timezone
from typing import Optional, List, Tuple, Dict, Any
from sqlalchemy.orm import Session
from sqlalchemy import desc
from fastapi import HTTPException

from backend.models.trade import Execution, TradingIdea, DescriptionBlock, Attachment, BlockAttachment, DelayedReview
from backend.models.catalogs import SetupFactor
from backend.schemas.trade import SetupFactorBrief, DescriptionBlockResponse, BlockAttachmentItem, ExecutionResponse
from backend.schemas.delayed_review import (
    DelayedReviewQueueMetrics,
    DelayedReviewCandidate,
    DelayedReviewCreate,
    DelayedReviewResponse,
    DelayedReviewHistoryItem,
    DelayedReviewDetailResponse,
)

def get_tz(name: Optional[str]) -> zoneinfo.ZoneInfo:
    if not name:
        return zoneinfo.ZoneInfo("Europe/Kyiv")
    try:
        return zoneinfo.ZoneInfo(name.strip())
    except Exception:
        return zoneinfo.ZoneInfo("Europe/Kyiv")

def parse_time_str(time_str: Optional[str]) -> Optional[time]:
    if not time_str or not time_str.strip():
        return None
    try:
        parts = time_str.strip().split(":")
        h = int(parts[0])
        m = int(parts[1]) if len(parts) > 1 else 0
        s = int(parts[2]) if len(parts) > 2 else 0
        return time(h, m, s)
    except Exception:
        return None

def calculate_exit_datetime_utc(execution: Execution) -> Tuple[Optional[datetime], Optional[str]]:
    """
    Calculates the exact UTC exit datetime for an execution.
    - If exit_date is None: returns (None, "missing_exit_date").
    - If exit_time is present and valid: uses exit_time in execution's timezone.
    - If exit_time is missing/invalid: conservative fallback is 23:59:59 in execution's timezone.
    """
    if execution.exit_date is None or getattr(execution, "exit_date_source", None) == "inferred_import_same_day":
        return None, "missing_or_inferred_exit_date"

    tz = get_tz(execution.timezone)
    exit_t = parse_time_str(execution.exit_time)

    if exit_t is None:
        # Conservative legacy/date-only rule: end of calendar day (23:59:59)
        exit_t = time(23, 59, 59)

    dt_local = datetime.combine(execution.exit_date, exit_t).replace(tzinfo=tz)
    dt_utc = dt_local.astimezone(timezone.utc)
    return dt_utc, None

def check_execution_eligibility(
    execution: Execution,
    now_utc: Optional[datetime] = None
) -> Dict[str, Any]:
    """
    Evaluates whether an execution is eligible for delayed review.
    Returns a dict with 'status' ('completed', 'open', 'missed', 'unresolved', 'upcoming', 'available')
    and 'is_eligible' (bool).
    """
    if now_utc is None:
        now_utc = datetime.now(timezone.utc)
    elif now_utc.tzinfo is None:
        now_utc = now_utc.replace(tzinfo=timezone.utc)

    # 1. Non-trade executions or open executions
    if execution.result == "Open":
        return {"status": "open", "is_eligible": False}
    if execution.result == "Missed":
        return {"status": "missed", "is_eligible": False}

    # 2. Check if already reviewed
    if execution.delayed_review and execution.delayed_review.status == "completed":
        return {"status": "completed", "is_eligible": False}

    # 3. Check exit date
    if execution.exit_date is None or getattr(execution, "exit_date_source", None) == "inferred_import_same_day":
        return {
            "status": "unresolved",
            "is_eligible": False,
            "reason": "Inferred exit date on imported execution" if getattr(execution, "exit_date_source", None) == "inferred_import_same_day" else "Missing exit date on closed execution"
        }

    # 4. Calculate UTC close moment
    exit_dt_utc, error = calculate_exit_datetime_utc(execution)
    if exit_dt_utc is None:
        return {
            "status": "unresolved",
            "is_eligible": False,
            "reason": error or "Could not calculate exit time"
        }

    # 5. Check 168-hour threshold (7 days)
    eligible_at_utc = exit_dt_utc + timedelta(hours=168)
    hours_since_exit = (now_utc - exit_dt_utc).total_seconds() / 3600.0

    if now_utc >= eligible_at_utc:
        return {
            "status": "available",
            "is_eligible": True,
            "exit_dt_utc": exit_dt_utc,
            "eligible_at": eligible_at_utc,
            "hours_since_exit": round(hours_since_exit, 2),
        }
    else:
        return {
            "status": "upcoming",
            "is_eligible": False,
            "exit_dt_utc": exit_dt_utc,
            "eligible_at": eligible_at_utc,
            "hours_since_exit": round(hours_since_exit, 2),
        }

def get_queue_metrics(
    db: Session,
    now_utc: Optional[datetime] = None
) -> DelayedReviewQueueMetrics:
    if now_utc is None:
        now_utc = datetime.now(timezone.utc)
    elif now_utc.tzinfo is None:
        now_utc = now_utc.replace(tzinfo=timezone.utc)

    executions = db.query(Execution).all()

    available_count = 0
    upcoming_count = 0
    unresolved_count = 0
    completed_count = 0

    for ex in executions:
        # Ignore unclosed / missed
        if ex.result in ("Open", "Missed"):
            continue

        if ex.delayed_review and ex.delayed_review.status == "completed":
            completed_count += 1
            continue

        elig = check_execution_eligibility(ex, now_utc)
        st = elig.get("status")
        if st == "available":
            available_count += 1
        elif st == "upcoming":
            upcoming_count += 1
        elif st == "unresolved":
            unresolved_count += 1

    return DelayedReviewQueueMetrics(
        available_count=available_count,
        upcoming_count=upcoming_count,
        unresolved_count=unresolved_count,
        completed_count=completed_count,
    )

def build_candidate_response(
    execution: Execution,
    elig: Dict[str, Any]
) -> DelayedReviewCandidate:
    idea = execution.idea

    # Setup factors
    factors_resp = [
        SetupFactorBrief(id=f.id, name=f.name, category=f.category)
        for f in (idea.factors if idea else [])
    ]

    # Description blocks with attachments
    blocks_resp = []
    if idea and idea.description_blocks:
        for b in sorted(idea.description_blocks, key=lambda x: x.order_index):
            atts = []
            for ba in sorted(b.block_attachments, key=lambda x: x.order_index):
                if ba.attachment:
                    atts.append(BlockAttachmentItem(
                        attachment_id=ba.attachment.id,
                        order_index=ba.order_index,
                        url=f"/api/v1/attachments/{ba.attachment.id}",
                        original_filename=ba.attachment.original_filename,
                        file_size=ba.attachment.file_size
                    ))
            blocks_resp.append(DescriptionBlockResponse(
                id=b.id,
                idea_id=b.idea_id,
                section=b.section,
                timeframe=getattr(b, "timeframe", None),
                asset=getattr(b, "asset", None),
                order_index=b.order_index,
                content=b.content,
                attachments=atts,
                created_at=b.created_at
            ))

    strat_name = None
    if idea:
        strat_name = idea.strategy.name if idea.strategy else (idea.strategy_name_snapshot or idea.strategy_version or None)

    return DelayedReviewCandidate(
        execution_id=execution.id,
        idea_id=execution.idea_id,
        instrument=idea.instrument if idea else "UNKNOWN",
        instrument_category=idea.instrument_category if idea else "forex",
        title=idea.title if idea else None,
        direction=execution.direction,
        entry_date=execution.entry_date,
        entry_time=execution.entry_time,
        exit_date=execution.exit_date,
        exit_time=execution.exit_time,
        timezone=execution.timezone,
        trading_session=execution.trading_session,
        actual_risk_pct=execution.actual_risk_pct,
        planned_rr=execution.planned_rr,
        realized_r=execution.realized_r,
        calculated_pnl_pct=execution.calculated_pnl_pct,
        pnl_amount=execution.pnl_amount,
        result=execution.result,
        exit_reason=execution.exit_reason,
        management_reason=execution.management_reason,
        management_comment=execution.management_comment,
        strategy_id=idea.strategy_id if idea else None,
        strategy_name=strat_name,
        strategy_version=idea.strategy_version if idea else None,
        factors=factors_resp,
        blocks=blocks_resp,
        hours_since_exit=elig.get("hours_since_exit", 0.0),
        eligible_at=elig.get("eligible_at", datetime.now(timezone.utc)),
    )

def get_random_candidate(
    db: Session,
    exclude_ids: Optional[List[int]] = None,
    now_utc: Optional[datetime] = None
) -> Optional[DelayedReviewCandidate]:
    if now_utc is None:
        now_utc = datetime.now(timezone.utc)
    elif now_utc.tzinfo is None:
        now_utc = now_utc.replace(tzinfo=timezone.utc)

    if exclude_ids is None:
        exclude_ids = []

    executions = db.query(Execution).all()

    eligible_executions = []
    for ex in executions:
        if ex.result in ("Open", "Missed"):
            continue
        if ex.delayed_review and ex.delayed_review.status == "completed":
            continue

        elig = check_execution_eligibility(ex, now_utc)
        if elig.get("is_eligible"):
            eligible_executions.append((ex, elig))

    if not eligible_executions:
        return None

    # Filter out exclude_ids if possible
    pool = [item for item in eligible_executions if item[0].id not in exclude_ids]
    if not pool:
        # If all eligible were excluded, cycle through all eligible
        pool = eligible_executions

    chosen_ex, chosen_elig = random.choice(pool)
    return build_candidate_response(chosen_ex, chosen_elig)

def get_candidate_by_id(
    db: Session,
    execution_id: int,
    now_utc: Optional[datetime] = None
) -> DelayedReviewCandidate:
    execution = db.query(Execution).filter(Execution.id == execution_id).first()
    if not execution:
        raise HTTPException(status_code=404, detail=f"Execution #{execution_id} not found")

    elig = check_execution_eligibility(execution, now_utc)
    if not elig.get("is_eligible"):
        raise HTTPException(
            status_code=400,
            detail=f"Execution #{execution_id} is not eligible for delayed review (status: {elig.get('status')})"
        )

    return build_candidate_response(execution, elig)

def submit_delayed_review(
    db: Session,
    data: DelayedReviewCreate,
    now_utc: Optional[datetime] = None
) -> DelayedReviewResponse:
    execution = db.query(Execution).filter(Execution.id == data.execution_id).first()
    if not execution:
        raise HTTPException(status_code=404, detail=f"Execution #{data.execution_id} not found")

    # Check duplicate review
    existing = db.query(DelayedReview).filter(DelayedReview.execution_id == data.execution_id).first()
    if existing and existing.status == "completed":
        raise HTTPException(
            status_code=409,
            detail=f"Delayed review for Execution #{data.execution_id} already exists"
        )

    # Check eligibility
    elig = check_execution_eligibility(execution, now_utc)
    if not elig.get("is_eligible"):
        raise HTTPException(
            status_code=400,
            detail=f"Execution #{data.execution_id} is not eligible for delayed review ({elig.get('status')})"
        )

    if existing:
        existing.status = "completed"
        existing.blind_mode_used = data.blind_mode_used
        existing.entry_rating = data.entry_rating
        existing.discipline_rating = data.discipline_rating
        existing.management_rating = data.management_rating
        existing.psychology_rating = data.psychology_rating
        existing.exit_rating = data.exit_rating
        existing.answers = data.answers
        existing.key_takeaway = data.key_takeaway
        existing.action_items = data.action_items
        existing.form_version = data.form_version
        review = existing
    else:
        review = DelayedReview(
            execution_id=data.execution_id,
            status="completed",
            blind_mode_used=data.blind_mode_used,
            entry_rating=data.entry_rating,
            discipline_rating=data.discipline_rating,
            management_rating=data.management_rating,
            psychology_rating=data.psychology_rating,
            exit_rating=data.exit_rating,
            answers=data.answers,
            key_takeaway=data.key_takeaway,
            action_items=data.action_items,
            form_version=data.form_version,
        )
        db.add(review)

    # Commit only the delayed review - DO NOT TOUCH execution financial fields!
    db.commit()
    db.refresh(review)

    return DelayedReviewResponse.model_validate(review)

def list_history(db: Session) -> List[DelayedReviewHistoryItem]:
    reviews = (
        db.query(DelayedReview)
        .filter(DelayedReview.status == "completed")
        .order_by(desc(DelayedReview.created_at))
        .all()
    )

    items = []
    for r in reviews:
        ex = r.execution
        idea = ex.idea if ex else None
        items.append(DelayedReviewHistoryItem(
            id=r.id,
            execution_id=r.execution_id,
            idea_id=ex.idea_id if ex else 0,
            instrument=idea.instrument if idea else "UNKNOWN",
            direction=ex.direction if ex else "Unknown",
            exit_date=ex.exit_date if ex else None,
            result=ex.result if ex else "Unspecified",
            realized_r=ex.realized_r if ex else None,
            blind_mode_used=r.blind_mode_used,
            entry_rating=r.entry_rating,
            discipline_rating=r.discipline_rating,
            management_rating=r.management_rating,
            psychology_rating=r.psychology_rating,
            exit_rating=r.exit_rating,
            key_takeaway=r.key_takeaway,
            reviewed_at=r.created_at,
        ))

    return items

def get_review_detail(db: Session, review_id: int) -> DelayedReviewDetailResponse:
    review = db.query(DelayedReview).filter(DelayedReview.id == review_id).first()
    if not review:
        raise HTTPException(status_code=404, detail=f"Delayed review #{review_id} not found")

    execution = review.execution
    if not execution:
        raise HTTPException(status_code=404, detail="Associated execution not found")

    idea = execution.idea

    factors_resp = [
        SetupFactorBrief(id=f.id, name=f.name, category=f.category)
        for f in (idea.factors if idea else [])
    ]

    blocks_resp = []
    if idea and idea.description_blocks:
        for b in sorted(idea.description_blocks, key=lambda x: x.order_index):
            atts = []
            for ba in sorted(b.block_attachments, key=lambda x: x.order_index):
                if ba.attachment:
                    atts.append(BlockAttachmentItem(
                        attachment_id=ba.attachment.id,
                        order_index=ba.order_index,
                        url=f"/api/v1/attachments/{ba.attachment.id}",
                        original_filename=ba.attachment.original_filename,
                        file_size=ba.attachment.file_size
                    ))
            blocks_resp.append(DescriptionBlockResponse(
                id=b.id,
                idea_id=b.idea_id,
                section=b.section,
                timeframe=getattr(b, "timeframe", None),
                asset=getattr(b, "asset", None),
                order_index=b.order_index,
                content=b.content,
                attachments=atts,
                created_at=b.created_at
            ))

    strat_name = None
    if idea:
        strat_name = idea.strategy.name if idea.strategy else (idea.strategy_name_snapshot or idea.strategy_version or None)

    tags = []
    if execution.management_tags:
        try:
            tags = json.loads(execution.management_tags)
        except Exception:
            tags = []

    ex_resp = ExecutionResponse(
        id=execution.id,
        idea_id=execution.idea_id,
        account_id=execution.account_id,
        account_name=execution.account.name if execution.account else None,
        direction=execution.direction,
        entry_date=execution.entry_date,
        entry_time=execution.entry_time,
        exit_date=execution.exit_date,
        exit_time=execution.exit_time,
        timezone=execution.timezone,
        trading_session=execution.trading_session,
        entry_time_source=execution.entry_time_source or "legacy_unverified",
        actual_risk_pct=execution.actual_risk_pct,
        target_pct=execution.target_pct,
        realized_r=execution.realized_r,
        planned_rr=execution.planned_rr,
        calculated_pnl_pct=execution.calculated_pnl_pct,
        pnl_amount=execution.pnl_amount,
        result=execution.result,
        discipline_entry=execution.discipline_entry or "unrated",
        discipline_management=execution.discipline_management or "unrated",
        discipline_exit=execution.discipline_exit or "unrated",
        management_tags=tags,
        duration_minutes=execution.duration_minutes,
        management_reason=execution.management_reason,
        management_comment=execution.management_comment,
        exit_reason=execution.exit_reason,
        created_at=execution.created_at,
        updated_at=execution.updated_at,
    )

    rev_resp = DelayedReviewResponse.model_validate(review)

    return DelayedReviewDetailResponse(
        review=rev_resp,
        execution=ex_resp,
        idea_id=idea.id if idea else 0,
        instrument=idea.instrument if idea else "UNKNOWN",
        title=idea.title if idea else None,
        strategy_name=strat_name,
        factors=factors_resp,
        blocks=blocks_resp,
    )
