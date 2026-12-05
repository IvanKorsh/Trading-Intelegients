import json
import uuid
from typing import Optional, List, Tuple
from datetime import date, datetime, timezone
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import desc, asc, func, case
from fastapi import HTTPException

from backend.models.trade import TradingIdea, Execution, DescriptionBlock, Attachment, BlockAttachment
from backend.models.catalogs import Instrument, Strategy, SetupFactor
from backend.models.account import Account
from backend.models.draft import Draft
from backend.schemas.trade import (
    TradingIdeaCreate, TradingIdeaUpdate, TradingIdeaDetailResponse,
    ExecutionResponse, DescriptionBlockResponse, BlockAttachmentItem, SetupFactorBrief,
    ExecutionQuickCloseRequest
)
from backend.schemas.journal import (
    JournalListItem,
    JournalExecutionItem,
    JournalListResponse,
    JournalSummary,
    JournalFactorBrief,
)
from backend.services.calculation_service import (
    categorize_instrument, calculate_duration_minutes, detect_trading_session,
    resolve_planned_rr_and_target, resolve_realized_r_and_pnl,
    classify_financial_result, is_financial_result_inconsistent
)
from backend.services.catalog_service import ensure_instrument_exists

def build_idea_detail_response(idea: TradingIdea) -> TradingIdeaDetailResponse:
    executions_resp = []
    for ex in idea.executions:
        acc_name = ex.account.name if ex.account else f"Account #{ex.account_id}"
        tags = []
        try:
            if ex.management_tags:
                tags = json.loads(ex.management_tags)
        except Exception:
            tags = []

        executions_resp.append(ExecutionResponse(
            id=ex.id,
            idea_id=ex.idea_id,
            account_id=ex.account_id,
            account_name=acc_name,
            direction=ex.direction,
            entry_date=ex.entry_date,
            entry_time=ex.entry_time,
            exit_date=ex.exit_date,
            exit_time=ex.exit_time,
            timezone=ex.timezone,
            trading_session=ex.trading_session,
            entry_time_source=ex.entry_time_source or "legacy_unverified",
            actual_risk_pct=ex.actual_risk_pct,
            target_pct=ex.target_pct,
            realized_r=ex.realized_r,
            planned_rr=ex.planned_rr,
            calculated_pnl_pct=ex.calculated_pnl_pct,
            pnl_amount=ex.pnl_amount,
            result=ex.result,
            discipline_entry=ex.discipline_entry or "unrated",
            discipline_management=ex.discipline_management or "unrated",
            discipline_exit=ex.discipline_exit or "unrated",
            management_tags=tags,
            duration_minutes=ex.duration_minutes,
            management_reason=ex.management_reason,
            management_comment=ex.management_comment,
            exit_reason=ex.exit_reason,
            exit_attachment_id=ex.exit_attachment_id,
            entry_price=ex.entry_price,
            sl_price=ex.sl_price,
            tp_price=ex.tp_price,
            post_exit_audit_json=ex.post_exit_audit_json,
            exit_attachment=BlockAttachmentItem(
                attachment_id=ex.exit_attachment.id,
                order_index=0,
                url=f"/api/v1/attachments/{ex.exit_attachment.id}",
                original_filename=ex.exit_attachment.original_filename,
                file_size=ex.exit_attachment.file_size
            ) if ex.exit_attachment else None,
            created_at=ex.created_at,
            updated_at=ex.updated_at
        ))

    blocks_resp = []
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

    factors_resp = [
        SetupFactorBrief(id=f.id, name=f.name, category=f.category)
        for f in idea.factors
    ]

    strat_name = idea.strategy.name if idea.strategy else (idea.strategy_name_snapshot or idea.strategy_version or None)

    return TradingIdeaDetailResponse(
        id=idea.id,
        client_id=idea.client_id,
        instrument=idea.instrument,
        instrument_category=idea.instrument_category,
        title=idea.title,
        status=idea.status,
        strategy_id=idea.strategy_id,
        strategy_name=strat_name,
        strategy_version=idea.strategy_version,
        is_playbook_example=bool(idea.is_playbook_example),
        playbook_type=idea.playbook_type,
        playbook_notes=idea.playbook_notes,
        post_exit_note=idea.post_exit_note,
        factors=factors_resp,
        created_at=idea.created_at,
        updated_at=idea.updated_at,
        executions=executions_resp,
        blocks=blocks_resp
    )

def create_trade_idea(db: Session, data: TradingIdeaCreate) -> TradingIdeaDetailResponse:
    # 1. Idempotency Check (only treat as duplicate if submitted within 5s with identical instrument & title;
    # if a draft reused an old client_id later, assign a fresh UUID so the new trade is never lost!)
    effective_client_id = data.client_id
    existing = db.query(TradingIdea).filter(TradingIdea.client_id == effective_client_id).first()
    if existing:
        is_instant_retry = False
        try:
            if existing.created_at:
                created_dt = existing.created_at
                if created_dt.tzinfo is None:
                    created_dt = created_dt.replace(tzinfo=timezone.utc)
                age_sec = abs((datetime.now(timezone.utc) - created_dt).total_seconds())
                if (
                    age_sec <= 5.0
                    and existing.instrument == data.instrument.strip().upper()
                    and (existing.title or "") == (data.title or "")
                ):
                    is_instant_retry = True
        except Exception:
            pass

        if is_instant_retry:
            return build_idea_detail_response(existing)
        effective_client_id = str(uuid.uuid4())

    # 2. Validate Accounts
    for ex in data.executions:
        acc = db.query(Account).filter(Account.id == ex.account_id).first()
        if not acc:
            raise HTTPException(status_code=400, detail=f"Account #{ex.account_id} not found")

    category = categorize_instrument(data.instrument)

    # Auto-register/touch instrument in user catalog
    ensure_instrument_exists(db, data.instrument, category)

    # 3. Determine Automated Idea Status
    if data.status == "missed":
        computed_status = "missed"
    elif not data.executions:
        computed_status = "open"
    elif any(e.result == "Open" for e in data.executions):
        computed_status = "open"
    elif any(e.result == "Unspecified" for e in data.executions):
        computed_status = "open"
    elif any(e.result == "Missed" for e in data.executions) and not any(e.result in ("Win", "Lose", "BE") for e in data.executions):
        computed_status = "missed"
    else:
        computed_status = "closed"

    strat_name_snapshot = None
    if data.strategy_id:
        st = db.query(Strategy).filter(Strategy.id == data.strategy_id).first()
        if st:
            strat_name_snapshot = st.name

    # Playbook Example is only valid when attached to a Strategy
    if data.is_playbook_example and not data.strategy_id:
        raise HTTPException(
            status_code=400,
            detail="Торгова ідея повинна мати вибрану стратегію для додавання до прикладів Playbook"
        )

    is_playbook = bool(data.strategy_id and data.is_playbook_example)
    pb_type = data.playbook_type if is_playbook else None
    pb_notes = data.playbook_notes if is_playbook else None

    idea = TradingIdea(
        client_id=effective_client_id,
        instrument=data.instrument.strip().upper(),
        instrument_category=category,
        title=data.title,
        status=computed_status,
        strategy_id=data.strategy_id,
        strategy_name_snapshot=strat_name_snapshot,
        strategy_version=data.strategy_version,
        is_playbook_example=is_playbook,
        playbook_type=pb_type,
        playbook_notes=pb_notes,
        post_exit_note=data.post_exit_note
    )

    if data.factor_ids:
        factors = db.query(SetupFactor).filter(SetupFactor.id.in_(data.factor_ids)).all()
        idea.factors = factors

    db.add(idea)
    db.flush()  # To get idea.id

    # 4. Create Executions
    for ex_data in data.executions:
        # Evaluate session if entry_time is provided
        session = detect_trading_session(
            entry_date=ex_data.entry_date,
            entry_time_str=ex_data.entry_time,
            tz_name=ex_data.timezone,
            instrument_category=category
        )
        planned_rr, target_pct = resolve_planned_rr_and_target(
            ex_data.actual_risk_pct, ex_data.planned_rr, ex_data.target_pct
        )
        realized_r, calculated_pnl_pct = resolve_realized_r_and_pnl(
            ex_data.actual_risk_pct, ex_data.realized_r, ex_data.calculated_pnl_pct
        )
        duration = calculate_duration_minutes(ex_data.entry_time, ex_data.exit_time)

        # Canonical result classification:
        # If numeric R is provided, mathematical truth strictly determines Win / Lose / BE.
        # Otherwise, preserve non-financial result (Open, Missed, Unspecified) or client-specified result.
        if realized_r is not None:
            canonical_result = classify_financial_result(realized_r)
        elif ex_data.result:
            canonical_result = ex_data.result
        else:
            canonical_result = "Unspecified"

        tags_json = json.dumps(ex_data.management_tags or [])

        execution = Execution(
            idea_id=idea.id,
            account_id=ex_data.account_id,
            direction=ex_data.direction,
            entry_date=ex_data.entry_date,
            entry_time=ex_data.entry_time,
            exit_date=ex_data.exit_date,
            exit_time=ex_data.exit_time,
            exit_date_source=ex_data.exit_date_source or ("manual" if ex_data.exit_date else None),
            timezone=ex_data.timezone,
            trading_session=session,
            entry_time_source=ex_data.entry_time_source or "manual",
            actual_risk_pct=ex_data.actual_risk_pct,
            target_pct=target_pct,
            realized_r=realized_r,
            planned_rr=planned_rr,
            calculated_pnl_pct=calculated_pnl_pct,
            pnl_amount=ex_data.pnl_amount,
            result=canonical_result,
            discipline_entry=ex_data.discipline_entry or "unrated",
            discipline_management=ex_data.discipline_management or "unrated",
            discipline_exit=ex_data.discipline_exit or "unrated",
            management_tags=tags_json,
            duration_minutes=duration,
            management_reason=ex_data.management_reason,
            management_comment=ex_data.management_comment,
            exit_reason=ex_data.exit_reason,
            exit_attachment_id=ex_data.exit_attachment_id,
            entry_price=ex_data.entry_price,
            sl_price=ex_data.sl_price,
            tp_price=ex_data.tp_price,
            post_exit_audit_json=ex_data.post_exit_audit_json
        )
        db.add(execution)

    # 5. Create Description Blocks & Attachments
    # Skip empty template blocks (no content, no attachments, no timeframe)
    valid_blocks = [
        b for b in data.blocks
        if (b.content and b.content.strip()) or (b.attachment_ids and len(b.attachment_ids) > 0) or (b.timeframe and b.timeframe.strip())
    ]
    for b_idx, block_data in enumerate(valid_blocks):
        block = DescriptionBlock(
            idea_id=idea.id,
            section=block_data.section,
            timeframe=block_data.timeframe.strip() if block_data.timeframe else None,
            asset=block_data.asset.strip() if block_data.asset else None,
            order_index=block_data.order_index if block_data.order_index is not None else b_idx,
            content=block_data.content or ""
        )
        db.add(block)
        db.flush()

        for a_idx, att_id in enumerate(block_data.attachment_ids):
            att = db.query(Attachment).filter(Attachment.id == att_id).first()
            if att:
                db.add(BlockAttachment(
                    block_id=block.id,
                    attachment_id=att.id,
                    order_index=a_idx
                ))

    # 6. Cleanup associated draft if supplied
    if data.draft_id:
        db.query(Draft).filter(Draft.draft_id == data.draft_id).delete()

    db.commit()
    db.refresh(idea)
    return build_idea_detail_response(idea)

def get_trade_idea_detail(db: Session, idea_id: int) -> Optional[TradingIdeaDetailResponse]:
    idea = db.query(TradingIdea).filter(TradingIdea.id == idea_id).first()
    if not idea:
        return None
    return build_idea_detail_response(idea)

def update_trade_idea(db: Session, idea_id: int, data: TradingIdeaUpdate) -> Optional[TradingIdeaDetailResponse]:
    idea = db.query(TradingIdea).filter(TradingIdea.id == idea_id).first()
    if not idea:
        return None

    if data.instrument is not None:
        idea.instrument = data.instrument.strip().upper()
        idea.instrument_category = categorize_instrument(idea.instrument)
        ensure_instrument_exists(db, idea.instrument, idea.instrument_category)
    if data.title is not None:
        idea.title = data.title
    if data.status == "missed":
        idea.status = "missed"
    elif data.executions is not None:
        if not data.executions:
            idea.status = "open"
        elif any(e.result == "Open" for e in data.executions):
            idea.status = "open"
        elif any(e.result == "Unspecified" for e in data.executions):
            idea.status = "open"
        elif any(e.result == "Missed" for e in data.executions) and not any(e.result in ("Win", "Lose", "BE") for e in data.executions):
            idea.status = "missed"
        else:
            idea.status = "closed"
    elif data.status is not None:
        idea.status = data.status
    if "strategy_id" in data.model_fields_set:
        idea.strategy_id = data.strategy_id if data.strategy_id and data.strategy_id != 0 else None
        if idea.strategy_id:
            st = db.query(Strategy).filter(Strategy.id == idea.strategy_id).first()
            if st:
                idea.strategy_name_snapshot = st.name
        else:
            idea.strategy_name_snapshot = None
            # If strategy is removed, playbook example is safely deactivated
            idea.is_playbook_example = False
            idea.playbook_type = None
            idea.playbook_notes = None

    if data.is_playbook_example is not None:
        if data.is_playbook_example:
            current_strat = data.strategy_id if data.strategy_id is not None else idea.strategy_id
            if not current_strat:
                raise HTTPException(
                    status_code=400,
                    detail="Торгова ідея повинна мати вибрану стратегію для додавання до прикладів Playbook"
                )
            idea.is_playbook_example = True
        else:
            idea.is_playbook_example = False

    if data.playbook_type is not None:
        idea.playbook_type = data.playbook_type
    if data.playbook_notes is not None:
        idea.playbook_notes = data.playbook_notes
    if "post_exit_note" in data.model_fields_set:
        idea.post_exit_note = data.post_exit_note

    if data.strategy_version is not None:
        idea.strategy_version = data.strategy_version
    if data.factor_ids is not None:
        factors = db.query(SetupFactor).filter(SetupFactor.id.in_(data.factor_ids)).all()
        idea.factors = factors

    # If executions are passed, update or replace
    if data.executions is not None:
        db.query(Execution).filter(Execution.idea_id == idea.id).delete()
        category = idea.instrument_category
        for ex_data in data.executions:
            session = detect_trading_session(
                entry_date=ex_data.entry_date,
                entry_time_str=ex_data.entry_time,
                tz_name=ex_data.timezone,
                instrument_category=category
            )
            planned_rr, target_pct = resolve_planned_rr_and_target(
                ex_data.actual_risk_pct, ex_data.planned_rr, ex_data.target_pct
            )
            realized_r, calculated_pnl_pct = resolve_realized_r_and_pnl(
                ex_data.actual_risk_pct, ex_data.realized_r, ex_data.calculated_pnl_pct
            )
            duration = calculate_duration_minutes(ex_data.entry_time, ex_data.exit_time)

            if realized_r is not None:
                canonical_result = classify_financial_result(realized_r)
            elif ex_data.result:
                canonical_result = ex_data.result
            else:
                canonical_result = "Unspecified"

            tags_json = json.dumps(ex_data.management_tags or [])

            db.add(Execution(
                idea_id=idea.id,
                account_id=ex_data.account_id,
                direction=ex_data.direction,
                entry_date=ex_data.entry_date,
                entry_time=ex_data.entry_time,
                exit_date=ex_data.exit_date,
                exit_time=ex_data.exit_time,
                exit_date_source=ex_data.exit_date_source or ("manual" if ex_data.exit_date else None),
                timezone=ex_data.timezone,
                trading_session=session,
                entry_time_source=ex_data.entry_time_source or "manual",
                actual_risk_pct=ex_data.actual_risk_pct,
                target_pct=target_pct,
                realized_r=realized_r,
                planned_rr=planned_rr,
                calculated_pnl_pct=calculated_pnl_pct,
                pnl_amount=ex_data.pnl_amount,
                result=canonical_result,
                discipline_entry=ex_data.discipline_entry or "unrated",
                discipline_management=ex_data.discipline_management or "unrated",
                discipline_exit=ex_data.discipline_exit or "unrated",
                management_tags=tags_json,
                duration_minutes=duration,
                management_reason=ex_data.management_reason,
                management_comment=ex_data.management_comment,
                exit_reason=ex_data.exit_reason,
                exit_attachment_id=ex_data.exit_attachment_id,
                entry_price=ex_data.entry_price,
                sl_price=ex_data.sl_price,
                tp_price=ex_data.tp_price,
                post_exit_audit_json=ex_data.post_exit_audit_json
            ))

    # If blocks are passed, replace
    if data.blocks is not None:
        db.query(DescriptionBlock).filter(DescriptionBlock.idea_id == idea.id).delete()
        valid_blocks = [
            b for b in data.blocks
            if (b.content and b.content.strip()) or (b.attachment_ids and len(b.attachment_ids) > 0) or (b.timeframe and b.timeframe.strip()) or (b.asset and b.asset.strip())
        ]
        for b_idx, block_data in enumerate(valid_blocks):
            block = DescriptionBlock(
                idea_id=idea.id,
                section=block_data.section,
                timeframe=block_data.timeframe.strip() if block_data.timeframe else None,
                asset=block_data.asset.strip() if block_data.asset else None,
                order_index=block_data.order_index if block_data.order_index is not None else b_idx,
                content=block_data.content or ""
            )
            db.add(block)
            db.flush()

            for a_idx, att_id in enumerate(block_data.attachment_ids):
                att = db.query(Attachment).filter(Attachment.id == att_id).first()
                if att:
                    db.add(BlockAttachment(
                        block_id=block.id,
                        attachment_id=att.id,
                        order_index=a_idx
                    ))

    db.commit()
    db.refresh(idea)
    return build_idea_detail_response(idea)

def quick_close_execution(
    db: Session,
    execution_id: int,
    data: ExecutionQuickCloseRequest
) -> TradingIdeaDetailResponse:
    execution = db.query(Execution).filter(Execution.id == execution_id).first()
    if not execution:
        raise HTTPException(status_code=404, detail=f"Execution #{execution_id} not found")

    idea = execution.idea
    if not idea:
        raise HTTPException(status_code=404, detail="Associated trading idea not found")

    # 1. Resolve financial R and PnL %
    realized_r, calculated_pnl_pct = resolve_realized_r_and_pnl(
        execution.actual_risk_pct, data.realized_r, data.calculated_pnl_pct
    )

    # 2. Canonical result classification:
    # Ensure strict consistency between numeric result and status
    if realized_r is not None:
        result = classify_financial_result(realized_r)
    elif data.result in ("Win", "Lose", "BE"):
        result = data.result
    else:
        result = "Unspecified"

    # 3. Calculate duration if exit_time is provided
    duration = calculate_duration_minutes(execution.entry_time, data.exit_time) if data.exit_time else execution.duration_minutes

    # 4. Update Execution
    execution.exit_date = data.exit_date
    execution.exit_time = data.exit_time
    execution.exit_date_source = data.exit_date_source or "manual"
    execution.realized_r = realized_r
    execution.calculated_pnl_pct = calculated_pnl_pct
    if data.pnl_amount is not None:
        execution.pnl_amount = data.pnl_amount
    execution.result = result
    if duration is not None:
        execution.duration_minutes = duration

    if data.discipline_entry:
        execution.discipline_entry = data.discipline_entry
    if data.discipline_management:
        execution.discipline_management = data.discipline_management
    if data.discipline_exit:
        execution.discipline_exit = data.discipline_exit
    if data.management_tags is not None:
        execution.management_tags = json.dumps(data.management_tags)
    if data.management_reason is not None:
        execution.management_reason = data.management_reason
    if data.management_comment is not None:
        execution.management_comment = data.management_comment
    if data.exit_reason is not None:
        execution.exit_reason = data.exit_reason
    if data.exit_attachment_id is not None:
        execution.exit_attachment_id = data.exit_attachment_id if data.exit_attachment_id > 0 else None

    # 5. Check if all executions of the idea are now closed
    # Note: Do not alter or touch other executions
    all_closed = True
    for ex in idea.executions:
        if ex.id != execution.id and ex.result in ("Open", "Unspecified"):
            all_closed = False
            break
    if all_closed and result in ("Win", "Lose", "BE", "Missed"):
        idea.status = "closed"

    # 6. Atomic Review Blocks update: preserve Analysis blocks, update Review blocks ONLY if non-empty review_blocks passed
    if data.review_blocks and len(data.review_blocks) > 0:
        existing_review_blocks = [b for b in idea.description_blocks if b.section == "review"]
        for old_b in existing_review_blocks:
            db.delete(old_b)
        db.flush()

        max_analysis_order = 0
        analysis_blocks = [b for b in idea.description_blocks if b.section == "analysis"]
        if analysis_blocks:
            max_analysis_order = max(b.order_index for b in analysis_blocks) + 1

        for r_idx, block_data in enumerate(data.review_blocks):
            if not block_data.content and not block_data.attachment_ids:
                continue
            block = DescriptionBlock(
                idea_id=idea.id,
                section="review",
                timeframe=getattr(block_data, "timeframe", None),
                order_index=max_analysis_order + r_idx,
                content=block_data.content
            )
            db.add(block)
            db.flush()

            for a_idx, att_id in enumerate(block_data.attachment_ids):
                att = db.query(Attachment).filter(Attachment.id == att_id).first()
                if att:
                    db.add(BlockAttachment(
                        block_id=block.id,
                        attachment_id=att.id,
                        order_index=a_idx
                    ))

    db.commit()
    db.refresh(idea)
    return build_idea_detail_response(idea)

def delete_trade_idea(db: Session, idea_id: int) -> bool:
    idea = db.query(TradingIdea).filter(TradingIdea.id == idea_id).first()
    if not idea:
        return False
    db.delete(idea)
    db.commit()
    return True

def list_journal(
    db: Session,
    instrument: Optional[str] = None,
    account_id: Optional[int] = None,
    direction: Optional[str] = None,
    result: Optional[str] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    strategy_id: Optional[int] = None,
    is_playbook_example: Optional[bool] = None,
    playbook_type: Optional[str] = None,
    sort_order: str = "desc",
    limit: int = 50,
    offset: int = 0
) -> JournalListResponse:
    query = db.query(TradingIdea).outerjoin(Execution, TradingIdea.id == Execution.idea_id)

    if instrument:
        query = query.filter(TradingIdea.instrument.ilike(f"%{instrument.strip()}%"))
    if account_id:
        query = query.filter(Execution.account_id == account_id)
    if direction:
        query = query.filter(Execution.direction == direction)
    if result:
        query = query.filter(Execution.result == result)
    if start_date:
        query = query.filter(Execution.entry_date >= start_date)
    if end_date:
        query = query.filter(Execution.entry_date <= end_date)
    if strategy_id is not None:
        query = query.filter(TradingIdea.strategy_id == strategy_id)
    if is_playbook_example is not None:
        query = query.filter(TradingIdea.is_playbook_example == is_playbook_example)
    if playbook_type:
        query = query.filter(TradingIdea.playbook_type == playbook_type)

    query = query.group_by(TradingIdea.id)
    total_count = query.count()

    # Determine sort keys:
    # 1. Primary: Trade entry date (Execution.entry_date, falling back to TradingIdea.created_at date)
    # 2. Secondary: Verified trade time (only 'auto', 'confirmed', 'manual'; legacy_unverified is NULL)
    # 3. Tertiary: Stable key (TradingIdea.id)
    trade_date = func.coalesce(func.min(Execution.entry_date), func.date(TradingIdea.created_at))
    trade_time = func.max(
        case(
            (Execution.entry_time_source.in_(["auto", "confirmed", "manual"]), Execution.entry_time),
            else_=None
        )
    )

    is_asc = str(sort_order).lower() in ("asc", "oldest")
    if is_asc:
        order_clauses = [
            asc(trade_date),
            asc(trade_time).nullslast(),
            asc(TradingIdea.id)
        ]
    else:
        order_clauses = [
            desc(trade_date),
            desc(trade_time).nullslast(),
            desc(TradingIdea.id)
        ]

    ideas = (
        query.options(
            joinedload(TradingIdea.executions).joinedload(Execution.account),
            joinedload(TradingIdea.strategy),
            joinedload(TradingIdea.factors),
            joinedload(TradingIdea.description_blocks).joinedload(DescriptionBlock.block_attachments),
        )
        .order_by(*order_clauses)
        .offset(offset)
        .limit(limit)
        .all()
    )

    items = []
    for idea in ideas:
        att_count = sum(len(b.block_attachments) for b in idea.description_blocks)
        strat_name = idea.strategy.name if idea.strategy else (idea.strategy_name_snapshot or idea.strategy_version or None)
        factors_brief = [
            JournalFactorBrief(id=f.id, name=f.name, category=f.category)
            for f in (idea.factors or [])
        ]
        primary_ex = idea.executions[0] if idea.executions else None
        if not primary_ex:
            items.append(JournalListItem(
                idea_id=idea.id,
                client_id=idea.client_id,
                instrument=idea.instrument,
                instrument_category=idea.instrument_category,
                title=idea.title,
                status="planned" if idea.status == "open" else idea.status,
                strategy_id=idea.strategy_id,
                strategy_name=strat_name,
                strategy_version=idea.strategy_version,
                is_playbook_example=bool(idea.is_playbook_example),
                playbook_type=idea.playbook_type,
                playbook_notes=idea.playbook_notes,
                post_exit_note=idea.post_exit_note,
                created_at=idea.created_at,
                executions_count=0,
                attachments_count=att_count,
                factors=factors_brief,
                execution_id=None,
                account_id=0,
                account_name="—",
                direction="—",
                entry_date=idea.created_at.date(),
                entry_time=None,
                trading_session=None,
                actual_risk_pct=0.0,
                planned_rr=None,
                realized_r=None,
                calculated_pnl_pct=None,
                result="Planned" if idea.status != "missed" else "Missed",
                exit_reason=None,
                executions=[]
            ))
            continue
        
        acc_name = primary_ex.account.name if primary_ex.account else f"Account #{primary_ex.account_id}"

        executions_list: List[JournalExecutionItem] = []
        for ex in idea.executions:
            ex_acc_name = ex.account.name if ex.account else f"Account #{ex.account_id}"
            inconsistent = is_financial_result_inconsistent(ex.realized_r, ex.result)
            executions_list.append(JournalExecutionItem(
                id=ex.id,
                account_id=ex.account_id,
                account_name=ex_acc_name,
                direction=ex.direction,
                entry_date=ex.entry_date,
                entry_time=ex.entry_time,
                exit_date=ex.exit_date,
                exit_time=ex.exit_time,
                exit_date_source=getattr(ex, "exit_date_source", None),
                trading_session=ex.trading_session,
                actual_risk_pct=ex.actual_risk_pct,
                planned_rr=ex.planned_rr,
                target_pct=ex.target_pct,
                realized_r=ex.realized_r,
                calculated_pnl_pct=ex.calculated_pnl_pct,
                pnl_amount=ex.pnl_amount,
                result=ex.result,
                exit_reason=ex.exit_reason,
                management_comment=ex.management_comment,
                entry_price=ex.entry_price,
                sl_price=ex.sl_price,
                tp_price=ex.tp_price,
                post_exit_audit_json=ex.post_exit_audit_json,
                discipline_entry=ex.discipline_entry,
                discipline_management=ex.discipline_management,
                discipline_exit=ex.discipline_exit,
                is_inconsistent=inconsistent
            ))

        # Determine multi-execution and multi-account semantics for top-level item fields
        unique_acc_ids = set(ex.account_id for ex in idea.executions)
        directions = set(ex.direction for ex in idea.executions)
        item_direction = primary_ex.direction if len(directions) == 1 else "Mixed"

        closed_execs = [e for e in idea.executions if e.result in ("Win", "Lose", "BE")]

        if len(idea.executions) == 1:
            item_acc_id = primary_ex.account_id
            item_acc_name = acc_name
            item_realized_r = primary_ex.realized_r
            item_pnl_pct = primary_ex.calculated_pnl_pct
            item_result = primary_ex.result
        elif len(unique_acc_ids) == 1:
            # Same-account multi-execution: aggregate R and PnL% safely
            item_acc_id = primary_ex.account_id
            item_acc_name = acc_name
            valid_rs = [e.realized_r for e in closed_execs if e.realized_r is not None]
            item_realized_r = round(sum(valid_rs), 2) if valid_rs else None
            valid_pnls = [e.calculated_pnl_pct for e in closed_execs if e.calculated_pnl_pct is not None]
            item_pnl_pct = round(sum(valid_pnls), 2) if valid_pnls else None

            if item_realized_r is not None:
                item_result = classify_financial_result(item_realized_r)
            elif closed_execs:
                results_set = set(e.result for e in closed_execs)
                item_result = closed_execs[0].result if len(results_set) == 1 else "Mixed"
            else:
                item_result = primary_ex.result
        else:
            # Multi-account executions: aggregate R is ambiguous without portfolio weighting.
            # Do not fabricate a synthetic number; preserve individual values in `executions`.
            item_acc_id = primary_ex.account_id
            item_acc_name = "Multi-Account"
            item_realized_r = None
            item_pnl_pct = None
            if closed_execs:
                results_set = set(e.result for e in closed_execs)
                item_result = closed_execs[0].result if len(results_set) == 1 else "Mixed"
            else:
                item_result = primary_ex.result

        # Determine idea level lifecycle status:
        # Planned: no executions
        # In Progress: at least one Open execution
        # Unspecified: incomplete executions
        # Missed: all executions are Missed and no financial closed, or idea.status == 'missed'
        # Closed: all executions are closed
        has_open = any(e.result == "Open" for e in idea.executions)
        has_unspecified = any(e.result == "Unspecified" for e in idea.executions)
        all_missed = len(idea.executions) > 0 and all(e.result == "Missed" for e in idea.executions)

        if len(idea.executions) == 0:
            idea_status = "missed" if idea.status == "missed" else "planned"
        elif has_open:
            idea_status = "in_progress"
        elif has_unspecified:
            idea_status = "unspecified"
        elif all_missed or idea.status == "missed":
            idea_status = "missed"
        else:
            idea_status = "closed"

        items.append(JournalListItem(
            idea_id=idea.id,
            client_id=idea.client_id,
            instrument=idea.instrument,
            instrument_category=idea.instrument_category,
            title=idea.title,
            status=idea_status,
            strategy_id=idea.strategy_id,
            strategy_name=strat_name,
            strategy_version=idea.strategy_version,
            is_playbook_example=bool(idea.is_playbook_example),
            playbook_type=idea.playbook_type,
            playbook_notes=idea.playbook_notes,
            post_exit_note=idea.post_exit_note,
            created_at=idea.created_at,
            executions_count=len(idea.executions),
            attachments_count=att_count,
            factors=factors_brief,
            execution_id=primary_ex.id,
            account_id=item_acc_id,
            account_name=item_acc_name,
            direction=item_direction,
            entry_date=primary_ex.entry_date,
            entry_time=primary_ex.entry_time,
            trading_session=primary_ex.trading_session,
            actual_risk_pct=primary_ex.actual_risk_pct,
            planned_rr=primary_ex.planned_rr,
            realized_r=item_realized_r,
            calculated_pnl_pct=item_pnl_pct,
            result=item_result,
            exit_reason=primary_ex.exit_reason,
            executions=executions_list
        ))

    # Calculate summary over all matching records (not just current page pagination)
    all_matching_ideas = query.options(joinedload(TradingIdea.executions)).all()
    closed_count = 0
    open_count = 0
    missed_count = 0
    wins_count = 0
    losses_count = 0
    be_count = 0
    null_r_count = 0
    sum_r = 0.0
    r_trades_count = 0

    for idea in all_matching_ideas:
        if idea.executions:
            has_open = any(e.result == "Open" for e in idea.executions)
            has_unspecified = any(e.result == "Unspecified" for e in idea.executions)
            all_missed = all(e.result == "Missed" for e in idea.executions)

            if has_open or has_unspecified or idea.status in ("open", "in_progress"):
                open_count += 1
            elif all_missed or idea.status in ("missed", "cancelled"):
                missed_count += 1
            else:
                closed_count += 1
                for ex in idea.executions:
                    if account_id and ex.account_id != account_id:
                        continue
                    if direction and ex.direction != direction:
                        continue
                    if result and ex.result != result:
                        continue
                    if start_date and ex.entry_date and ex.entry_date < start_date:
                        continue
                    if end_date and ex.entry_date and ex.entry_date > end_date:
                        continue

                    if ex.result in ("Open", "Missed", "Unspecified"):
                        continue

                    res = ex.result
                    r_val = ex.realized_r

                    if r_val is not None:
                        sum_r += r_val
                        r_trades_count += 1
                        classified = classify_financial_result(r_val)
                        if classified == "Win":
                            wins_count += 1
                        elif classified == "Lose":
                            losses_count += 1
                        elif classified == "BE":
                            be_count += 1
                    else:
                        null_r_count += 1
                        if res == "Win":
                            wins_count += 1
                        elif res == "Lose":
                            losses_count += 1
                        elif res == "BE":
                            be_count += 1
        else:
            if idea.status in ("missed", "cancelled"):
                missed_count += 1
            else:
                open_count += 1

    decided = wins_count + losses_count
    wr = round((wins_count / decided) * 100, 1) if decided > 0 else None
    exp = round(sum_r / r_trades_count, 2) if r_trades_count > 0 else None

    summary_obj = JournalSummary(
        total_ideas=total_count,
        closed_count=closed_count,
        open_count=open_count,
        missed_count=missed_count,
        wins_count=wins_count,
        losses_count=losses_count,
        be_count=be_count,
        winrate=wr,
        expectancy=exp,
        net_r=round(sum_r, 2),
        null_r_count=null_r_count
    )

    return JournalListResponse(
        items=items,
        total_count=total_count,
        limit=limit,
        offset=offset,
        summary=summary_obj
    )
