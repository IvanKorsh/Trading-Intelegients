import os
import json
import uuid
import hashlib
import shutil
import logging
from typing import Dict, Any, List, Optional, Tuple
from datetime import datetime, timezone, date
from pathlib import Path
from sqlalchemy.orm import Session
from sqlalchemy import desc
from fastapi import HTTPException

from backend.config import settings
from backend.models.trade import TradingIdea, Execution, DescriptionBlock, DelayedReview
from backend.models.catalogs import Strategy, SetupFactor
from backend.models.account import Account
from backend.services.analytics.metrics_engine import calculate_core_financial_metrics
from backend.services.calculation_service import classify_financial_result
from backend.ai.adapter import ai_adapter
from backend.ai.trade_intelligence import build_trade_context, evaluate_trade_data_sufficiency
from backend.services.ai_secrets import is_test_environment
from backend.services.provenance_service import get_execution_ids_for_source, get_idea_ids_for_source

logger = logging.getLogger("continuous_intelligence")

DEFAULT_STORAGE_FILE = Path("data/continuous_intelligence.json")
FINGERPRINT_SCHEMA_VERSION = 2

class StorageCorruptionError(RuntimeError):
    """Raised when continuous intelligence storage is corrupted and cannot be safely loaded."""
    pass

def _get_continuous_storage_path() -> Path:
    if os.environ.get("CONTINUOUS_AI_FILE"):
        p = Path(os.environ["CONTINUOUS_AI_FILE"])
        p.parent.mkdir(parents=True, exist_ok=True)
        return p
    data_dir_env = os.environ.get("DATA_DIR")
    if data_dir_env:
        d = Path(data_dir_env)
        d.mkdir(parents=True, exist_ok=True)
        return d / "continuous_intelligence.json"
    if is_test_environment():
        test_dir = Path("data/test")
        test_dir.mkdir(parents=True, exist_ok=True)
        return test_dir / "continuous_intelligence_test.json"
    DEFAULT_STORAGE_FILE.parent.mkdir(parents=True, exist_ok=True)
    return DEFAULT_STORAGE_FILE

def _get_default_state() -> Dict[str, Any]:
    return {
        "version": 1,
        "last_updated_at": None,
        "active_model": None,
        "trade_fingerprints": {},  # str(idea_id) -> {fingerprint, schema_version, analyzed_at, run_id, status}
        "runs": [],  # list of run records
        "profile": {
            "total_trades_analyzed": 0,
            "total_executions_analyzed": 0,
            "behavioral_patterns": [],
            "recurring_errors": [],
            "positive_changes": [],
            "actionable_priorities": [],
            "summary": "Аналіз торгової поведінки ще не виконувався. Запустіть пакетний аналіз для формування профілю.",
            "confidence_level": "none",
            "language": "uk"
        },
        "deep_dive_cache": {},  # str(idea_id) -> TradeIntelligenceResponse dict
        "translation_cache": {} # str(cache_key) -> translated dict
    }

def _validate_continuous_data(data: Any) -> Dict[str, Any]:
    if not isinstance(data, dict):
        raise StorageCorruptionError("Root continuous intelligence JSON must be an object.")
    if "version" not in data or not isinstance(data["version"], int):
        raise StorageCorruptionError("Missing or invalid 'version' field in continuous intelligence data.")
    if "profile" not in data or not isinstance(data["profile"], dict):
        raise StorageCorruptionError("Missing or invalid 'profile' field in continuous intelligence data.")
    if "trade_fingerprints" not in data or not isinstance(data["trade_fingerprints"], dict):
        data["trade_fingerprints"] = {}
    if "runs" not in data or not isinstance(data["runs"], list):
        data["runs"] = []
    if "deep_dive_cache" not in data or not isinstance(data["deep_dive_cache"], dict):
        data["deep_dive_cache"] = {}
    if "translation_cache" not in data or not isinstance(data["translation_cache"], dict):
        data["translation_cache"] = {}
    return data

def load_continuous_data() -> Dict[str, Any]:
    path = _get_continuous_storage_path()
    if not path.exists():
        initial = _get_default_state()
        save_continuous_data(initial)
        return initial

    bak_path = path.with_suffix(".bak")
    try:
        with open(path, "r", encoding="utf-8") as f:
            raw = json.load(f)
            return _validate_continuous_data(raw)
    except Exception as e:
        logger.error(f"Error loading continuous intelligence data from {path}: {e}")
        # Try fallback to .bak if available
        if bak_path.exists():
            try:
                with open(bak_path, "r", encoding="utf-8") as bf:
                    bak_raw = json.load(bf)
                    valid_bak = _validate_continuous_data(bak_raw)
                    logger.warning(f"Successfully recovered continuous intelligence data from durable backup {bak_path}")
                    return valid_bak
            except Exception as be:
                logger.error(f"Durable backup {bak_path} also failed to load: {be}")
        # Fail closed: DO NOT return empty dict or default state which would overwrite disk on next save!
        raise StorageCorruptionError(
            f"Failed to load continuous intelligence data from {path}: {e}. "
            "Storage access aborted to prevent data loss."
        )

def save_continuous_data(data: Dict[str, Any]) -> None:
    path = _get_continuous_storage_path()
    _validate_continuous_data(data)

    unique_suffix = f".tmp_{uuid.uuid4().hex}"
    temp_path = path.parent / f"{path.name}{unique_suffix}"
    bak_path = path.with_suffix(".bak")

    data["last_updated_at"] = datetime.now(timezone.utc).isoformat()
    try:
        with open(temp_path, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False, default=str)
            f.flush()
            os.fsync(f.fileno())

        # If target file exists and is non-empty, keep/update durable .bak copy first
        if path.exists() and path.stat().st_size > 0:
            try:
                shutil.copy2(path, bak_path)
            except Exception as copy_err:
                logger.warning(f"Could not update .bak copy before replace: {copy_err}")

        # Atomic filesystem replacement
        temp_path.replace(path)
    except Exception as e:
        logger.error(f"Error saving continuous intelligence data to {path}: {e}")
        if temp_path.exists():
            try:
                temp_path.unlink()
            except Exception:
                pass
        raise

# --- Fingerprinting Engine ---

def compute_idea_fingerprint(idea: TradingIdea) -> str:
    """
    Computes a deterministic SHA-256 fingerprint of a TradingIdea and all its related data:
    Idea title/playbook, Strategy (rules/timeframes/sessions), Factors (id/name/category),
    Executions (dates/times/risk/targets/discipline/comments/delayed review),
    Description Blocks (sections/timeframes/content/attachments with SHA-256).
    Any user edit changes the fingerprint, allowing immediate stale detection.
    """
    strat = idea.strategy
    strat_tuple = (
        strat.id if strat else None,
        strat.name if strat else idea.strategy_name_snapshot,
        strat.rules_notes if strat else None,
        strat.target_sessions if strat else None,
        strat.timeframes if strat else None,
    )

    factors_tuple = tuple(sorted([
        (f.id, f.name, getattr(f, "category", ""))
        for f in idea.factors
    ])) if idea.factors else ()

    execs_list = []
    for ex in sorted(idea.executions, key=lambda x: x.id):
        rev = ex.delayed_review
        rev_tuple = (
            rev.id if rev else None,
            rev.status if rev else None,
            rev.blind_mode_used if rev else None,
            rev.entry_rating if rev else None,
            rev.discipline_rating if rev else None,
            rev.management_rating if rev else None,
            rev.psychology_rating if rev else None,
            rev.exit_rating if rev else None,
            rev.answers if rev else None,
            rev.key_takeaway if rev else None,
            rev.action_items if rev else None,
        )
        execs_list.append((
            ex.id,
            ex.account_id,
            ex.direction,
            str(ex.entry_date),
            ex.entry_time,
            str(ex.exit_date) if ex.exit_date else None,
            ex.exit_time,
            ex.actual_risk_pct,
            ex.target_pct,
            ex.planned_rr,
            ex.realized_r,
            ex.result,
            ex.discipline_entry,
            ex.discipline_management,
            ex.discipline_exit,
            ex.exit_reason,
            ex.management_reason,
            ex.management_comment,
            ex.exit_attachment_id,
            ex.exit_attachment.file_hash if getattr(ex, "exit_attachment", None) else None,
            tuple(sorted(ex.management_tags or [])),
            rev_tuple
        ))

    blocks_list = []
    for b in sorted(idea.description_blocks, key=lambda x: x.order_index):
        att_tuples = []
        for ba in sorted(b.block_attachments, key=lambda x: x.order_index):
            att_tuples.append((
                ba.attachment_id,
                ba.order_index,
                ba.attachment.file_hash if ba.attachment else None,
                ba.attachment.original_filename if ba.attachment else None,
            ))
        blocks_list.append((
            b.id,
            b.section,
            b.timeframe,
            b.order_index,
            b.content,
            tuple(att_tuples)
        ))

    canonical_obj = {
        "fingerprint_schema_version": FINGERPRINT_SCHEMA_VERSION,
        "idea_id": idea.id,
        "client_id": idea.client_id,
        "instrument": idea.instrument,
        "title": idea.title,
        "status": idea.status,
        "is_playbook_example": idea.is_playbook_example,
        "playbook_type": idea.playbook_type,
        "playbook_notes": idea.playbook_notes,
        "strategy": strat_tuple,
        "factors": factors_tuple,
        "executions": execs_list,
        "blocks": blocks_list
    }

    serialized = json.dumps(canonical_obj, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()

# --- Queue & Status Scanner ---

def get_batch_analysis_queue(db: Session, trade_source: str = "native") -> Dict[str, Any]:
    """
    Scans trading ideas in the journal against the continuous intelligence store,
    filtered by trade_source ('native', 'all', or 'imported').
    Identifies new trades, modified (stale) trades, and up-to-date trades.
    """
    stored_data = load_continuous_data()
    fingerprints = stored_data.get("trade_fingerprints", {})

    target_idea_ids = get_idea_ids_for_source(db, trade_source)
    query = db.query(TradingIdea)
    if target_idea_ids is not None:
        query = query.filter(TradingIdea.id.in_(target_idea_ids))
    ideas = query.order_by(desc(TradingIdea.id)).all()
    
    target_exec_ids = get_execution_ids_for_source(db, trade_source)
    queue_items = []
    new_count = 0
    modified_count = 0
    up_to_date_count = 0
    total_executions_count = 0

    for idea in ideas:
        if target_exec_ids is not None:
            exec_count = sum(1 for ex in idea.executions if ex.id in target_exec_ids)
        else:
            exec_count = len(idea.executions)
        total_executions_count += exec_count
        current_fp = compute_idea_fingerprint(idea)
        stored_entry = fingerprints.get(str(idea.id))

        if not stored_entry:
            status = "NEW"
            new_count += 1
        elif stored_entry.get("fingerprint") != current_fp:
            status = "MODIFIED"
            modified_count += 1
        else:
            status = "UP_TO_DATE"
            up_to_date_count += 1

        queue_items.append({
            "idea_id": idea.id,
            "instrument": idea.instrument,
            "title": idea.title or f"{idea.instrument} Setup",
            "executions_count": exec_count,
            "status": status,
            "last_analyzed_at": stored_entry.get("analyzed_at") if stored_entry else None,
            "fingerprint": current_fp
        })

    # Sort queue: MODIFIED and NEW first, then UP_TO_DATE
    queue_items.sort(key=lambda x: (0 if x["status"] == "MODIFIED" else (1 if x["status"] == "NEW" else 2), -x["idea_id"]))

    pending_count = new_count + modified_count
    estimated_tokens = pending_count * 750
    # Gemini Flash pricing ~ $0.35 per 1M tokens
    estimated_cost_usd = round((estimated_tokens / 1_000_000) * 0.35, 5)

    return {
        "total_journal_trades": len(ideas),
        "total_executions": total_executions_count,
        "analyzed_trades_count": up_to_date_count + modified_count,
        "up_to_date_count": up_to_date_count,
        "new_count": new_count,
        "modified_count": modified_count,
        "pending_count": pending_count,
        "estimated_tokens": estimated_tokens,
        "estimated_cost_usd": estimated_cost_usd,
        "cost_disclaimer": "Орієнтовна оцінка токенів може варіюватися залежно від кількості нотаток та довжини правил стратегії.",
        "queue": queue_items,
        "trade_source": trade_source,
        "is_small_sample": total_executions_count < 20
    }

# --- Deterministic Trend & Comparison Engine ---

def compute_rolling_trends(db: Session, trade_source: str = "native") -> Dict[str, Any]:
    """
    Computes deterministic quantitative trends and comparisons for the scoped trade_source:
    - Last 10, 20, and 50 executions.
    - Plan adherence % (discipline entry, management, exit).
    - Premature Break-Even rate.
    - Performance across strategies.
    All numbers are 100% deterministic via AnalyticsEngine.
    """
    target_exec_ids = get_execution_ids_for_source(db, trade_source)
    query = (
        db.query(Execution)
        .join(TradingIdea, Execution.idea_id == TradingIdea.id)
        .filter(Execution.result.in_(["Win", "Lose", "BE"]))
    )
    if target_exec_ids is not None:
        query = query.filter(Execution.id.in_(target_exec_ids))
    executions = query.order_by(desc(Execution.entry_date), desc(Execution.id)).all()

    total_closed = len(executions)

    def summarize_window(window_execs: List[Execution], target_size: int = 10) -> Dict[str, Any]:
        count = len(window_execs)
        is_sufficient = (count >= target_size)
        if not window_execs:
            return {
                "count": 0,
                "winrate": None,
                "expectancy_r": None,
                "net_r": None,
                "profit_factor": None,
                "plan_adherence_pct": None,
                "be_rate": None,
                "premature_be_rate": None,
                "plan_compliant_be_rate": None,
                "unknown_be_rate": None,
                "avg_risk_pct": None,
                "is_sample_sufficient": False
            }

        recs = [
            {
                "realized_r": e.realized_r,
                "result": e.result,
                "actual_risk_pct": e.actual_risk_pct
            }
            for e in window_execs
        ]
        metrics = calculate_core_financial_metrics(recs)

        # Plan adherence breakdown
        rated_count = 0
        fully_followed_count = 0

        # Exact Break-Even outcomes breakdown
        total_be_count = 0
        plan_compliant_be_count = 0
        suspected_premature_be_count = 0
        unknown_be_count = 0

        for e in window_execs:
            disc_fields = [e.discipline_entry, e.discipline_management, e.discipline_exit]
            active_fields = [d for d in disc_fields if d in ("followed", "deviated")]
            if active_fields:
                rated_count += 1
                if all(d == "followed" for d in active_fields):
                    fully_followed_count += 1

            is_be_exit = (e.exit_reason in ("Break-even Stop", "Break-Even", "BE") or e.result == "BE")
            if is_be_exit:
                total_be_count += 1
                if e.discipline_management == "followed":
                    plan_compliant_be_count += 1
                elif e.discipline_management == "deviated":
                    suspected_premature_be_count += 1
                else:
                    unknown_be_count += 1

        adherence_pct = round((fully_followed_count / rated_count) * 100, 1) if rated_count > 0 else None
        be_rate = round((total_be_count / count) * 100, 1) if count > 0 else None
        premature_be_rate = round((suspected_premature_be_count / count) * 100, 1) if count > 0 else None
        compliant_be_rate = round((plan_compliant_be_count / count) * 100, 1) if count > 0 else None
        unknown_be_rate = round((unknown_be_count / count) * 100, 1) if count > 0 else None
        avg_risk = round(sum(e.actual_risk_pct for e in window_execs) / count, 2) if count > 0 else None

        return {
            "count": count,
            "winrate": metrics.get("winrate"),
            "expectancy_r": metrics.get("expectancy"),
            "net_r": metrics.get("net_r"),
            "profit_factor": metrics.get("profit_factor"),
            "plan_adherence_pct": adherence_pct,
            "be_rate": be_rate,
            "premature_be_rate": premature_be_rate,
            "plan_compliant_be_rate": compliant_be_rate,
            "unknown_be_rate": unknown_be_rate,
            "avg_risk_pct": avg_risk,
            "is_sample_sufficient": is_sufficient
        }

    last_10 = summarize_window(executions[:10], target_size=10)
    last_20 = summarize_window(executions[:20], target_size=20)
    last_50 = summarize_window(executions[:50], target_size=50)

    # Discipline trajectory: Compare recent 10 to preceding 10 if total executions >= 20
    trajectory = "insufficient_data"
    if total_closed >= 20:
        recent_10 = summarize_window(executions[:10], target_size=10)
        prev_10 = summarize_window(executions[10:20], target_size=10)
        if recent_10["plan_adherence_pct"] is not None and prev_10["plan_adherence_pct"] is not None:
            diff = recent_10["plan_adherence_pct"] - prev_10["plan_adherence_pct"]
            if diff >= 5.0:
                trajectory = "improving"
            elif diff <= -5.0:
                trajectory = "declining"
            else:
                trajectory = "stable"
    elif total_closed >= 10:
        trajectory = "stable"

    # Strategy comparison
    strategies = db.query(Strategy).all()
    strategy_breakdown = []
    for s in strategies:
        strat_execs = [
            e for e in executions
            if e.idea and e.idea.strategy_id == s.id
        ]
        if strat_execs:
            summary = summarize_window(strat_execs, target_size=5)
            strategy_breakdown.append({
                "strategy_id": s.id,
                "strategy_name": s.name,
                "trades_count": summary["count"],
                "winrate": summary["winrate"],
                "expectancy_r": summary["expectancy_r"],
                "plan_adherence_pct": summary["plan_adherence_pct"]
            })

    return {
        "total_closed_executions": total_closed,
        "rolling_10": last_10,
        "rolling_20": last_20,
        "rolling_50": last_50,
        "discipline_trajectory": trajectory,
        "strategy_breakdown": strategy_breakdown
    }

# --- Incremental Batch Analysis Engine ---

def run_batch_analysis(
    db: Session,
    batch_size: int = 10,
    max_trades: Optional[int] = None,
    trade_source: str = "native",
    language: str = "uk"
) -> Dict[str, Any]:
    """
    Executes incremental batch analysis of new or modified trades in chunks up to batch_size,
    filtered by trade_source ('native', 'all', or 'imported') and localized to language ('uk' or 'en').
    Saves results of each chunk immediately so interruption allows safe continuation.
    Updates fingerprints, runs history, and cumulative behavioral profile.
    """
    queue_data = get_batch_analysis_queue(db, trade_source=trade_source)
    pending_items = [item for item in queue_data["queue"] if item["status"] in ("NEW", "MODIFIED")]

    if not pending_items:
        return {
            "status": "no_new_trades",
            "message": "Всі угоди в журналі вже проаналізовані. Немає нових або змінених записів." if language == "uk" else "All journal trades are already analyzed. No pending or modified trades.",
            "processed_count": 0,
            "tokens_used": 0,
            "cost_usd": 0.0,
            "runs_count": len(load_continuous_data().get("runs", []))
        }

    limit = min(len(pending_items), max_trades or batch_size)
    items_to_process = pending_items[:limit]

    run_id = f"run_{uuid.uuid4().hex[:8]}"
    start_time = datetime.now(timezone.utc).isoformat()
    active_adapter_model = ai_adapter.active_model
    active_provider = ai_adapter.active_provider

    stored_data = load_continuous_data()
    stored_fingerprints = stored_data.get("trade_fingerprints", {})
    profile = stored_data.get("profile", _get_default_state()["profile"])

    processed_idea_ids = []
    processed_execution_ids = []
    total_tokens_chunk = 0
    total_cost_chunk = 0.0

    # Collect trade context for this chunk
    chunk_contexts = []
    for q_item in items_to_process:
        idea = db.query(TradingIdea).filter(TradingIdea.id == q_item["idea_id"]).first()
        if not idea:
            continue
        ctx = build_trade_context(idea)
        sufficiency = evaluate_trade_data_sufficiency(ctx)
        ctx["sufficiency"] = sufficiency
        chunk_contexts.append((idea, ctx))
        processed_idea_ids.append(idea.id)
        for ex in idea.executions:
            processed_execution_ids.append(ex.id)

    # Deterministic Trend snapshot
    trends = compute_rolling_trends(db, trade_source=trade_source)

    # Generate insights via AI or deterministic Mock fallback with error containment
    try:
        behavioral_updates = _generate_batch_behavioral_insights(
            contexts=chunk_contexts,
            trends=trends,
            current_profile=profile,
            provider=active_provider,
            model=active_adapter_model,
            language=language
        )
    except Exception as exc:
        logger.error(f"Batch analysis chunk failed with error from provider '{active_provider}': {exc}")
        failed_run = {
            "run_id": run_id,
            "created_at": start_time,
            "provider": active_provider,
            "model": active_adapter_model,
            "trade_source": trade_source,
            "language": language,
            "ideas_count": len(processed_idea_ids),
            "executions_count": len(processed_execution_ids),
            "idea_ids": processed_idea_ids,
            "tokens_used": 0,
            "cost_usd": 0.0,
            "status": "failed",
            "error": str(exc)
        }
        stored_data["runs"].append(failed_run)
        save_continuous_data(stored_data)
        status_code = 503 if any(s in str(exc).lower() for s in ["503", "unavailable", "timeout"]) else (
            429 if any(s in str(exc).lower() for s in ["429", "quota", "rate limit"]) else 500
        )
        raise HTTPException(
            status_code=status_code,
            detail=f"Пакетний аналіз перервано через помилку AI-провайдера ({active_provider}): {exc}. "
                   "Угоди збережено в черзі для повторної спроби."
        )

    tokens_used = behavioral_updates.get("tokens_used", len(chunk_contexts) * 650)
    cost_usd = behavioral_updates.get("cost_usd", round(tokens_used / 1_000_000 * 0.35, 5))

    total_tokens_chunk += tokens_used
    total_cost_chunk += cost_usd

    # Update fingerprints for processed ideas
    now_iso = datetime.now(timezone.utc).isoformat()
    for idea, ctx in chunk_contexts:
        fp = compute_idea_fingerprint(idea)
        stored_fingerprints[str(idea.id)] = {
            "fingerprint": fp,
            "schema_version": FINGERPRINT_SCHEMA_VERSION,
            "analyzed_at": now_iso,
            "run_id": run_id,
            "status": "analyzed",
            "executions_count": len(idea.executions)
        }

    # Merge behavioral findings into cumulative profile
    merged_profile = _merge_profile_findings(profile, behavioral_updates, trends, db)
    merged_profile["language"] = language
    merged_profile["analyzed_source"] = trade_source

    # Record run
    run_record = {
        "run_id": run_id,
        "created_at": start_time,
        "provider": active_provider,
        "model": active_adapter_model,
        "trade_source": trade_source,
        "language": language,
        "ideas_count": len(processed_idea_ids),
        "executions_count": len(processed_execution_ids),
        "idea_ids": processed_idea_ids,
        "tokens_used": total_tokens_chunk,
        "cost_usd": total_cost_chunk,
        "status": "completed"
    }

    stored_data["runs"].append(run_record)
    stored_data["trade_fingerprints"] = stored_fingerprints
    stored_data["profile"] = merged_profile
    stored_data["active_model"] = active_adapter_model

    # Save immediately for atomic persistence & resume support
    save_continuous_data(stored_data)

    return {
        "status": "completed",
        "run_id": run_id,
        "processed_count": len(processed_idea_ids),
        "executions_count": len(processed_execution_ids),
        "tokens_used": total_tokens_chunk,
        "cost_usd": total_cost_chunk,
        "remaining_queue_count": len(pending_items) - len(processed_idea_ids),
        "model": active_adapter_model,
        "profile_summary": merged_profile.get("summary"),
        "trade_source": trade_source,
        "language": language
    }

def _generate_batch_behavioral_insights(
    contexts: List[Tuple[TradingIdea, Dict[str, Any]]],
    trends: Dict[str, Any],
    current_profile: Dict[str, Any],
    provider: str,
    model: str,
    language: str = "uk"
) -> Dict[str, Any]:
    """
    Analyzes the batch of trade contexts using either AI Provider Adapter
    or a rigorous deterministic simulator in Mock/Test mode.
    Respects selected language ('uk' or 'en') and Trading Intelligence V2 architecture.
    """
    # Allow mock generation ONLY if provider is explicitly 'mock' or in test environment
    if provider == "mock" or is_test_environment():
        return _mock_batch_behavioral_analysis(contexts, trends, language=language)

    # In production without key: DO NOT silently use mock!
    if not ai_adapter.has_key:
        raise HTTPException(
            status_code=400,
            detail=f"Ключ API для активного провайдера '{provider}' не налаштовано. Запуск пакетного аналізу зупинено для запобігання збереженню недостовірних даних."
        )

    # Prepare structured prompt for real AI model
    compact_trades = []
    for idea, ctx in contexts:
        exec_summaries = []
        accounts_used = set()
        for e in ctx["executions"]:
            acc_id = e.get("account_id")
            if acc_id is not None:
                accounts_used.add(acc_id)
            exec_summaries.append(
                f"Ex#{e['execution_id']} (Account #{acc_id or 'default'}) [{e['direction']}]: Result={e['result']}, R={e['realized_r']}, "
                f"Disc(Entry={e['discipline_entry']}, Mgmt={e['discipline_management']}, Exit={e['discipline_exit']}), "
                f"ExitReason={e['exit_reason']}"
            )
        multi_account_note = f" [Multi-Account: {len(accounts_used)} accounts]" if len(accounts_used) > 1 else ""
        compact_trades.append(
            f"Idea #{idea.id} [{idea.instrument}]{multi_account_note} Strategy='{ctx.get('strategy', {}).get('name') if ctx.get('strategy') else 'None'}': "
            + "; ".join(exec_summaries)
        )

    lang_name = "Ukrainian" if language == "uk" else "English"
    system_prompt = (
        f"You are the Behavioral Intelligence Analyst in Trading Intelligence V2.\n"
        f"Analyze the provided batch of journal trades alongside deterministic metrics.\n\n"
        f"CRITICAL REASONING & ACCURACY RULES:\n"
        f"1. MULTI-EXECUTION ARCHITECTURE: In Trading Intelligence V2, a single Trading Idea can have MULTIPLE Executions across different accounts (e.g. personal account + prop firm challenge accounts) or as planned scale-in entries / partial take-profits. Having multiple executions per Idea is NORMAL and VALID. NEVER classify multiple executions as 'churn', 'overtrading', or an execution error!\n"
        f"2. EVIDENCE STANDARDS FOR PATTERN TYPES:\n"
        f"   - 'confirmed_fact': ONLY use when verified with explicit recorded proof of rule breaches (such as discipline_management == 'deviated' or discipline_entry == 'deviated') across at least 3 distinct setups.\n"
        f"   - 'documentation_gap': Use for incomplete logging (unassigned strategy, unrated discipline, missing exit reasons). Documentation gaps are NOT rule violations or execution failures!\n"
        f"   - 'hypothesis': Potential behavioral tendency without documented rule breaches, or with limited evidence (2 setups).\n"
        f"   - 'observation': Single occurrence or descriptive note.\n"
        f"   NEVER assign 'confirmed_fact' to documentation gaps or unproven assumptions.\n"
        f"3. LANGUAGE: All output text (summary, pattern names, descriptions, recurring error titles, recommendations, positive changes, actionable priorities) MUST be written in {lang_name}. Preserve standard trading acronyms untranslated: RR, BE, SL, TP, FVG, Execution, Idea, Setup, Break-Even.\n"
        f"4. Never give trading signals or price forecasts.\n"
        f"5. Output strictly valid JSON matching this schema:\n"
        f"{{\n"
        f'  "summary": "Short 2-3 sentence overview of trader execution quality in {lang_name}",\n'
        f'  "patterns": [\n'
        f'    {{\n'
        f'      "name": "Short title in {lang_name}",\n'
        f'      "type": "confirmed_fact" | "hypothesis" | "observation" | "documentation_gap",\n'
        f'      "recurrence_count": int,\n'
        f'      "sample_size": int,\n'
        f'      "evidence_idea_ids": [int],\n'
        f'      "trend": "improving" | "stable" | "worsening",\n'
        f'      "description": "Clear explanation in {lang_name}"\n'
        f'    }}\n'
        f'  ],\n'
        f'  "recurring_errors": [\n'
        f'    {{\n'
        f'      "title": "Title of recurring mistake in {lang_name}",\n'
        f'      "category": "entry" | "management" | "exit" | "risk",\n'
        f'      "occurrences": int,\n'
        f'      "recommendation": "Concrete actionable fix in {lang_name}"\n'
        f'    }}\n'
        f'  ],\n'
        f'  "positive_changes": ["Disciplined actions verified in data in {lang_name}"],\n'
        f'  "actionable_priorities": ["1-3 single highest leverage process rules in {lang_name}"]\n'
        f"}}"
    )

    user_prompt = (
        f"Deterministic Trends Context:\n"
        f"Rolling 10 Adherence: {trends['rolling_10']['plan_adherence_pct']}%, Winrate: {trends['rolling_10']['winrate']}%, BE Rate: {trends['rolling_10']['premature_be_rate']}%\n"
        f"Rolling 50 Adherence: {trends['rolling_50']['plan_adherence_pct']}%, Discipline Trajectory: {trends['discipline_trajectory']}\n\n"
        f"Batch Trades ({len(contexts)} setups):\n" + "\n".join(compact_trades)
    )

    try:
        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt}
        ]
        raw_res = ai_adapter.execute_chat_completion(
            messages=messages,
            json_mode=True,
            temperature=0.2
        )
        content = raw_res.get("content", "").strip()
        # Strip potential markdown fences
        if content.startswith("```"):
            lines = content.splitlines()
            if lines[0].startswith("```"):
                lines = lines[1:]
            if lines and lines[-1].startswith("```"):
                lines = lines[:-1]
            content = "\n".join(lines).strip()

        parsed = json.loads(content)
        parsed["tokens_used"] = raw_res.get("tokens_used", len(contexts) * 750)
        parsed["cost_usd"] = raw_res.get("estimated_cost_usd", round(parsed["tokens_used"] / 1_000_000 * 0.35, 5))
        return parsed
    except Exception as e:
        logger.error(f"Batch AI analysis failed from provider '{provider}': {e}")
        # In production mode, silent mock fallback is strictly prohibited!
        if provider != "mock" and not is_test_environment():
            raise
        return _mock_batch_behavioral_analysis(contexts, trends, language=language)

def _mock_batch_behavioral_analysis(
    contexts: List[Tuple[TradingIdea, Dict[str, Any]]],
    trends: Dict[str, Any],
    language: str = "uk"
) -> Dict[str, Any]:
    """
    Deterministic rule-based behavioral insights for testing and offline modes.
    Strictly differentiates plan-compliant BE from suspected premature BE.
    Categorizes incomplete documentation as 'documentation_gap', NOT rule violation.
    Supports Ukrainian ('uk') and English ('en').
    """
    is_en = (language == "en")

    suspected_premature_be_ideas = []
    plan_compliant_be_ideas = []
    unknown_be_ideas = []
    mgmt_deviations = []
    entry_deviations = []
    exit_deviations = []
    followed_ideas = []
    unrated_discipline_ideas = []
    multi_account_ideas = []

    for idea, ctx in contexts:
        acc_ids = set()
        has_unrated = False
        for ex in ctx["executions"]:
            if ex.get("account_id") is not None:
                acc_ids.add(ex.get("account_id"))
            is_be = (ex["result"] == "BE" or ex["exit_reason"] in ("Break-even Stop", "Break-Even", "BE"))
            if is_be:
                if ex.get("discipline_management") == "deviated":
                    suspected_premature_be_ideas.append(idea.id)
                elif ex.get("discipline_management") == "followed":
                    plan_compliant_be_ideas.append(idea.id)
                else:
                    unknown_be_ideas.append(idea.id)

            if ex["discipline_management"] == "deviated":
                mgmt_deviations.append(idea.id)
            if ex["discipline_entry"] == "deviated":
                entry_deviations.append(idea.id)
            if ex["discipline_exit"] == "deviated":
                exit_deviations.append(idea.id)
            if all(ex.get(k) == "followed" for k in ("discipline_entry", "discipline_management", "discipline_exit")):
                followed_ideas.append(idea.id)
            if any(ex.get(k) == "unrated" for k in ("discipline_entry", "discipline_management", "discipline_exit")):
                has_unrated = True

        if has_unrated:
            unrated_discipline_ideas.append(idea.id)
        if len(acc_ids) > 1:
            multi_account_ideas.append(idea.id)

    patterns = []
    recurring_errors = []
    positive_changes = []

    # Premature BE pattern: ONLY if discipline_management was deviated!
    if suspected_premature_be_ideas:
        pattern_type = "confirmed_fact" if len(suspected_premature_be_ideas) >= 3 else (
            "hypothesis" if len(suspected_premature_be_ideas) == 2 else "observation"
        )
        patterns.append({
            "name": "Premature Break-Even Shift (BE)" if is_en else "Передчасне переведення в безубиток (BE)",
            "type": pattern_type,
            "recurrence_count": len(suspected_premature_be_ideas),
            "sample_size": len(contexts),
            "evidence_idea_ids": sorted(list(set(suspected_premature_be_ideas))),
            "trend": "stable" if len(suspected_premature_be_ideas) == 1 else "worsening",
            "description": (
                f"Premature Stop Loss shift to BE with rule deviation recorded in {len(suspected_premature_be_ideas)} of {len(contexts)} setups."
                if is_en else
                f"Зафіксовано передчасне переведення SL у безубиток з відхиленням від правил у {len(suspected_premature_be_ideas)} із {len(contexts)} сетапів."
            )
        })
        recurring_errors.append({
            "title": "Moving Stop Loss to BE before reaching 1R" if is_en else "Зміщення Stop Loss у BE до досягнення 1R",
            "category": "management",
            "occurrences": len(suspected_premature_be_ideas),
            "recommendation": (
                "Allow price room to reach target without premature intervention."
                if is_en else
                "Давати ціні простір для розвитку згідно з правилами стратегії без передчасного втручання."
            )
        })

    # Documentation Gap: Unrated discipline (NOT a rule breach!)
    if unrated_discipline_ideas:
        patterns.append({
            "name": "Incomplete Discipline Rating Documentation" if is_en else "Неповне заповнення оцінки дисципліни",
            "type": "documentation_gap",
            "recurrence_count": len(unrated_discipline_ideas),
            "sample_size": len(contexts),
            "evidence_idea_ids": sorted(list(set(unrated_discipline_ideas))),
            "trend": "stable",
            "description": (
                f"Discipline ratings (Entry/Mgmt/Exit) are unrated in {len(unrated_discipline_ideas)} setups. This is a documentation gap, not a discipline violation."
                if is_en else
                f"У {len(unrated_discipline_ideas)} сетапах не проставлено оцінку дисципліни входу/супроводження. Це документаційна прогалина, а не порушення правил."
            )
        })
        recurring_errors.append({
            "title": "Incomplete Post-Trade Discipline Journaling" if is_en else "Неповне заповнення оцінки дисципліни після закриття",
            "category": "management",
            "occurrences": len(unrated_discipline_ideas),
            "recommendation": (
                "Fill in Entry, Management, and Exit discipline ratings immediately after trade closing."
                if is_en else
                "Оцінювати дисципліну входу, супроводження та виходу одразу після закриття позиції."
            )
        })

    # Multi-account executions: positive recognition
    if multi_account_ideas:
        positive_changes.append(
            f"Synchronized execution of single trading idea across multiple accounts (Ideas #{', #'.join(map(str, sorted(set(multi_account_ideas))[:3]))})."
            if is_en else
            f"Синхронне виконання єдиної торгової ідеї на кількох рахунках (Ideas #{', #'.join(map(str, sorted(set(multi_account_ideas))[:3]))})."
        )

    # Plan-compliant BE: Positive recognition!
    if plan_compliant_be_ideas:
        positive_changes.append(
            (
                f"In {len(set(plan_compliant_be_ideas))} setups (Ideas #{', #'.join(map(str, sorted(set(plan_compliant_be_ideas))[:3]))}), planned break-even exit was executed according to management rules."
                if is_en else
                f"У {len(set(plan_compliant_be_ideas))} сетапах (Ideas #{', #'.join(map(str, sorted(set(plan_compliant_be_ideas))[:3]))}) зафіксовано плановий вихід у безубиток згідно з правилами супроводження."
            )
        )

    # General management deviations
    other_mgmt = [i for i in mgmt_deviations if i not in suspected_premature_be_ideas]
    if other_mgmt:
        recurring_errors.append({
            "title": "Deviation from trade management plan" if is_en else "Відхилення від плану супроводження угоди",
            "category": "management",
            "occurrences": len(other_mgmt),
            "recommendation": (
                "Document planned exit criteria before market entry."
                if is_en else
                "Фіксувати запланований чек-лист виходу в нотатках перед входом."
            )
        })

    # Positive changes for fully followed trades
    if followed_ideas:
        positive_changes.append(
            (
                f"In {len(set(followed_ideas))} setups (Ideas #{', #'.join(map(str, sorted(set(followed_ideas))[:3]))}), 100% plan adherence was maintained across entry and exit."
                if is_en else
                f"У {len(set(followed_ideas))} сетапах (Ideas #{', #'.join(map(str, sorted(set(followed_ideas))[:3]))}) зафіксовано 100% дотримання дисципліни входу та виходу."
            )
        )

    # Priorities
    if is_en:
        actionable_priorities = [
            "Do not move Stop Loss to Break-Even before price reaches at least 1.5R.",
            "Record explicit exit reason for every closed position."
        ]
        summary = (
            f"In this batch, {len(contexts)} setups were analyzed. "
            f"Rolling 10 plan adherence is {trends['rolling_10']['plan_adherence_pct'] or 'N/A'}%. "
            f"Primary growth opportunity is eliminating premature break-even intervention."
        )
    else:
        actionable_priorities = [
            "Не переводити Stop Loss у Break-Even, доки прибуток не досягне щонайменше 1.5R.",
            "Заповнювати опис причин виходу для кожної закритої позиції."
        ]
        summary = (
            f"У цьому пакеті проаналізовано {len(contexts)} угод. "
            f"Дисципліна плану в rolling-вікні становить {trends['rolling_10']['plan_adherence_pct'] or 'N/A'}%. "
            f"Головна зона росту — зменшення передчасних втручань у супроводження позиції."
        )

    return {
        "summary": summary,
        "patterns": patterns,
        "recurring_errors": recurring_errors,
        "positive_changes": positive_changes,
        "actionable_priorities": actionable_priorities,
        "tokens_used": len(contexts) * 620,
        "cost_usd": round((len(contexts) * 620 / 1_000_000) * 0.35, 5)
    }

def _merge_profile_findings(
    current_profile: Dict[str, Any],
    batch_insights: Dict[str, Any],
    trends: Dict[str, Any],
    db: Session
) -> Dict[str, Any]:
    """
    Merges batch insights into the cumulative trading profile.
    Maintains historical patterns, updates counts, and sets confidence level.
    Ensures documentation gaps are NOT escalated to confirmed rule violations.
    """
    total_ideas = db.query(TradingIdea).count()
    total_execs = db.query(Execution).count()

    existing_patterns = current_profile.get("behavioral_patterns", [])
    new_patterns = batch_insights.get("patterns", [])

    # Pattern merging by name
    patterns_by_name = {p["name"]: p for p in existing_patterns}
    for np in new_patterns:
        name = np["name"]
        np_type = np.get("type", "observation")
        if name in patterns_by_name:
            # Merge evidence
            existing = patterns_by_name[name]
            combined_evidence = sorted(list(set(existing.get("evidence_idea_ids", []) + np.get("evidence_idea_ids", []))))
            existing["evidence_idea_ids"] = combined_evidence
            existing["recurrence_count"] = len(combined_evidence)
            existing["sample_size"] = total_ideas

            # Type escalation logic preserving documentation_gap and requiring evidence for confirmed_fact
            ex_type = existing.get("type", "observation")
            if np_type in ("documentation_gap", "data_gap") or ex_type in ("documentation_gap", "data_gap"):
                existing["type"] = np_type if np_type in ("documentation_gap", "data_gap") else ex_type
            elif (np_type == "confirmed_fact" or ex_type == "confirmed_fact") and len(combined_evidence) >= 3:
                existing["type"] = "confirmed_fact"
            elif len(combined_evidence) >= 2:
                existing["type"] = "hypothesis"
            else:
                existing["type"] = "observation"

            existing["trend"] = np.get("trend", existing.get("trend", "stable"))
            existing["description"] = np.get("description", existing.get("description"))
        else:
            patterns_by_name[name] = np

    # Recurring errors merging
    existing_errors = {e["title"]: e for e in current_profile.get("recurring_errors", [])}
    for ne in batch_insights.get("recurring_errors", []):
        t = ne["title"]
        if t in existing_errors:
            existing_errors[t]["occurrences"] = existing_errors[t].get("occurrences", 1) + ne.get("occurrences", 1)
        else:
            existing_errors[t] = ne

    # Positive changes
    merged_positives = list(set(current_profile.get("positive_changes", []) + batch_insights.get("positive_changes", [])))

    # Confidence level
    if total_execs < 10:
        confidence = "low"
    elif total_execs < 30:
        confidence = "moderate"
    else:
        confidence = "high"

    return {
        "total_trades_analyzed": total_ideas,
        "total_executions_analyzed": total_execs,
        "summary": batch_insights.get("summary", current_profile.get("summary")),
        "behavioral_patterns": list(patterns_by_name.values()),
        "recurring_errors": list(existing_errors.values()),
        "positive_changes": merged_positives,
        "actionable_priorities": batch_insights.get("actionable_priorities", current_profile.get("actionable_priorities", [])),
        "confidence_level": confidence,
        "trend_comparison": trends
    }

def get_continuous_profile(db: Session, trade_source: str = "native") -> Dict[str, Any]:
    """
    Returns the persistent Continuous Trading Intelligence Profile scoped to trade_source ('native', 'all', 'imported'),
    updated with current live rolling trends and journal statistics for that source.
    """
    data = load_continuous_data()
    stored_profile = data.get("profile", _get_default_state()["profile"])
    profile = dict(stored_profile)
    queue_summary = get_batch_analysis_queue(db, trade_source=trade_source)
    live_trends = compute_rolling_trends(db, trade_source=trade_source)

    # Attach live trend comparison and queue status
    profile["trend_comparison"] = live_trends
    profile["total_journal_trades"] = queue_summary["total_journal_trades"]
    profile["total_executions"] = queue_summary["total_executions"]
    profile["pending_trades_count"] = queue_summary["pending_count"]
    profile["up_to_date_count"] = queue_summary["up_to_date_count"]
    profile["last_updated_at"] = data.get("last_updated_at")
    profile["active_model"] = data.get("active_model") or ai_adapter.active_model
    profile["trade_source"] = trade_source
    profile["analyzed_source"] = stored_profile.get("analyzed_source") or stored_profile.get("trade_source", "all")

    # Infer language
    detected_lang = stored_profile.get("language")
    if not detected_lang:
        summary_text = stored_profile.get("summary", "")
        has_cyrillic = any('\u0400' <= ch <= '\u04ff' for ch in summary_text)
        detected_lang = "uk" if has_cyrillic else "en"
    profile["language"] = detected_lang
    profile["is_small_sample"] = queue_summary["total_executions"] < 20

    # Adjust confidence level for the scoped sample
    total_execs = queue_summary["total_executions"]
    if total_execs < 20:
        profile["confidence_level"] = "low"
    elif total_execs < 50:
        profile["confidence_level"] = "moderate"
    else:
        profile["confidence_level"] = "high"

    # Scoped runs history
    runs = data.get("runs", [])
    if trade_source != "all":
        runs = [r for r in runs if r.get("trade_source") == trade_source or "trade_source" not in r]
    profile["runs_history"] = runs[-10:]

    return profile

# --- Translation Service on Demand ---

TRANSLATION_MAP_EN_TO_UK = {
    # Pattern names
    "Premature Break-Even Shift": "Передчасне переведення в безубиток (BE)",
    "Premature Break-Even Shift (BE)": "Передчасне переведення в безубиток (BE)",
    "Multi-Execution Churn": "Багатопозиційні виконання (аналіз кількох рахунків)",
    "Impulsive Re-entry": "Імпульсивний повторний вхід",
    "Unassigned Strategy": "Сетапи без закріпленої стратегії",
    "Unrated Discipline": "Неповне заповнення оцінки дисципліни",
    "Incomplete Discipline Rating Documentation": "Неповне заповнення оцінки дисципліни",
    "Systemic Rule Non-Compliance Across Recent Sample": "Відхилення від правил торгової системи",
    "Deviated Entry Execution": "Відхилення від правил входу",
    # Recurring errors
    "Premature Break-Even Activation": "Зміщення Stop Loss у BE до досягнення 1R",
    "Moving Stop Loss to BE before reaching 1R": "Зміщення Stop Loss у BE до досягнення 1R",
    "Incomplete Post-Trade Discipline Journaling": "Неповне заповнення оцінки дисципліни після закриття",
    "Incomplete Trade Tagging and Discipline Scoring": "Прогалина в оцінці дисципліни та виборі стратегії",
    "Deviation from trade management plan": "Відхилення від плану супроводження угоди",
}

TRANSLATION_MAP_UK_TO_EN = {
    # Pattern names
    "Передчасне переведення в безубиток (BE)": "Premature Break-Even Shift (BE)",
    "Багатопозиційні виконання (аналіз кількох рахунків)": "Multi-Account Execution Analysis",
    "Імпульсивний повторний вхід": "Impulsive Re-entry",
    "Сетапи без закріпленої стратегії": "Setups Without Assigned Strategy",
    "Неповне заповнення оцінки дисципліни": "Incomplete Discipline Rating Documentation",
    "Відхилення від правил торгової системи": "Systemic Rule Non-Compliance Across Recent Sample",
    "Відхилення від правил входу": "Deviated Entry Execution",
    # Recurring errors
    "Зміщення Stop Loss у BE до досягнення 1R": "Moving Stop Loss to BE before reaching 1R",
    "Неповне заповнення оцінки дисципліни після закриття": "Incomplete Post-Trade Discipline Journaling",
    "Прогалина в оцінці дисципліни та виборі стратегії": "Incomplete Trade Tagging and Discipline Scoring",
    "Відхилення від плану супроводження угоди": "Deviation from trade management plan",
}

def _translate_phrase(text: str, target_language: str = "uk") -> str:
    if not text or not isinstance(text, str):
        return text
    mapping = TRANSLATION_MAP_EN_TO_UK if target_language == "uk" else TRANSLATION_MAP_UK_TO_EN
    if text in mapping:
        return mapping[text]

    # Common phrase substitutions when translating to Ukrainian
    if target_language == "uk":
        res = text
        subs = [
            ("Complete the Entry, Management, and Exit discipline evaluations immediately after closing each trade.",
             "Заповнювати оцінку дисципліни входу, супроводження та виходу одразу після закриття кожної угоди."),
            ("Fill in Entry, Management, and Exit discipline ratings immediately after trade closing.",
             "Оцінювати дисципліну входу, супроводження та виходу одразу після закриття позиції."),
            ("Require strategy assignment and full post-trade discipline grading prior to logging trade outcomes.",
             "Закріплювати торгову стратегію та оцінювати дисципліну перед фіксацією результатів."),
            ("Allow price room to reach target without premature intervention.",
             "Давати ціні простір для розвитку згідно з правилами стратегії без передчасного втручання."),
            ("Implement a mandatory pre-trade entry verification step to block order placement when system setup criteria are not fully met.",
             "Впровадити обов'язковий чек-лист верифікації входу для блокування ордерів при неповному виконанні критеріїв сетапу."),
            ("Implement a mandatory pre-trade checklist review to arrest the rolling adherence decline and align macro compliance with the standard set in Idea #1.",
             "Використовувати обов'язковий чек-лист перед входом для зупинки спаду дисципліни та дотримання стандартів торгової системи."),
            ("Document planned exit criteria before market entry.",
             "Фіксувати запланований чек-лист виходу в нотатках перед входом."),
            ("Require pre-execution validation against written strategy rules before opening any new position to lift rolling 10 adherence above baseline target.",
             "Вимагати обов'язкову перевірку за письмовими правилами стратегії перед відкриттям будь-якої нової позиції для підвищення дисципліни у вікні R10."),
            ("Maintain strict stop-loss and break-even management protocols as demonstrated in Idea #1.",
             "Дотримуватися чітких протоколів управління Stop Loss та переведення в безубиток."),
            ("Do not move Stop Loss to Break-Even before price reaches at least 1.5R.",
             "Не переводити Stop Loss у Break-Even, доки прибуток не досягне щонайменше 1.5R."),
            ("Record explicit exit reason for every closed position.",
             "Заповнювати опис причин виходу для кожної закритої позиції."),
        ]
        for en_sub, uk_sub in subs:
            res = res.replace(en_sub, uk_sub)
        return res
    else:
        res = text
        subs_rev = [
            ("Не переводити Stop Loss у Break-Even, доки прибуток не досягне щонайменше 1.5R.",
             "Do not move Stop Loss to Break-Even before price reaches at least 1.5R."),
            ("Заповнювати опис причин виходу для кожної закритої позиції.",
             "Record explicit exit reason for every closed position."),
            ("Давати ціні простір для розвитку згідно з правилами стратегії без передчасного втручання.",
             "Allow price room to reach target without premature intervention."),
        ]
        for uk_sub, en_sub in subs_rev:
            res = res.replace(uk_sub, en_sub)
        return res

def translate_ai_report(
    db: Session,
    content_type: str,
    content_id: str = "profile",
    target_language: str = "uk"
) -> Dict[str, Any]:
    """
    Translates saved AI reports or cumulative profile on demand to target_language ('uk' or 'en').
    NEVER alters original raw profiles or database records.
    Caches translations under (content_type, content_id, target_language).
    """
    data = load_continuous_data()
    cache_key = f"{content_type}:{content_id}:{target_language}"
    translation_cache = data.setdefault("translation_cache", {})

    if cache_key in translation_cache:
        translated_res = dict(translation_cache[cache_key])
        if content_type == "continuous_profile":
            src = translated_res.get("trade_source", "native")
            queue_summary = get_batch_analysis_queue(db, trade_source=src)
            live_trends = compute_rolling_trends(db, trade_source=src)
            translated_res["trend_comparison"] = live_trends
            translated_res["total_journal_trades"] = queue_summary["total_journal_trades"]
            translated_res["total_executions"] = queue_summary["total_executions"]
            translated_res["pending_trades_count"] = queue_summary["pending_count"]
            translated_res["up_to_date_count"] = queue_summary["up_to_date_count"]
        return {"translated_data": translated_res, "from_cache": True}

    if content_type == "continuous_profile":
        raw_profile = data.get("profile", _get_default_state()["profile"])
        translated = dict(raw_profile)

        # Translate summary
        orig_summary = raw_profile.get("summary", "")
        if target_language == "uk":
            if "In this batch" in orig_summary or "analyzed" in orig_summary:
                translated["summary"] = "У цьому профілі підсумовано результати аналізу торгового процесу. Дисципліна плану та ключові точки росту відображають останні виконання."
            else:
                translated["summary"] = _translate_phrase(orig_summary, target_language="uk")
        else:
            if "У цьому пакеті" in orig_summary or "проаналізовано" in orig_summary:
                translated["summary"] = "This profile summarizes trading execution quality and discipline metrics across recent journal setups."
            else:
                translated["summary"] = _translate_phrase(orig_summary, target_language="en")

        # Translate patterns
        tr_patterns = []
        for pat in raw_profile.get("behavioral_patterns", []):
            p = dict(pat)
            p["name"] = _translate_phrase(p["name"], target_language)
            p["description"] = _translate_phrase(p["description"], target_language)
            # Reclassify documentation gaps if previously tagged as rule breaches
            if any(k in p["name"].lower() for k in ["unrated", "unassigned", "неповне", "без закріпленої", "документац"]):
                p["type"] = "documentation_gap"
            tr_patterns.append(p)
        translated["behavioral_patterns"] = tr_patterns

        # Translate recurring errors
        tr_errors = []
        for err in raw_profile.get("recurring_errors", []):
            e = dict(err)
            e["title"] = _translate_phrase(e["title"], target_language)
            e["recommendation"] = _translate_phrase(e["recommendation"], target_language)
            tr_errors.append(e)
        translated["recurring_errors"] = tr_errors

        # Translate positive changes
        translated["positive_changes"] = [
            _translate_phrase(pos, target_language) for pos in raw_profile.get("positive_changes", [])
        ]

        # Translate actionable priorities
        translated["actionable_priorities"] = [
            _translate_phrase(prio, target_language) for prio in raw_profile.get("actionable_priorities", [])
        ]

        translated["language"] = target_language
        translated["analyzed_source"] = raw_profile.get("analyzed_source") or raw_profile.get("trade_source", "all")

        # Attach live metrics
        src = translated.get("trade_source", "native")
        queue_summary = get_batch_analysis_queue(db, trade_source=src)
        live_trends = compute_rolling_trends(db, trade_source=src)
        translated["trend_comparison"] = live_trends
        translated["total_journal_trades"] = queue_summary["total_journal_trades"]
        translated["total_executions"] = queue_summary["total_executions"]
        translated["pending_trades_count"] = queue_summary["pending_count"]
        translated["up_to_date_count"] = queue_summary["up_to_date_count"]

        # Cache result atomically
        data["translation_cache"][cache_key] = translated
        save_continuous_data(data)
        return {"translated_data": translated, "from_cache": False}

    elif content_type == "trade_intelligence":
        cached_ti = data.get("deep_dive_cache", {}).get(str(content_id))
        if not cached_ti:
            from backend.ai.trade_intelligence import analyze_trade_idea
            ti_res = analyze_trade_idea(db, int(content_id), language=target_language).model_dump(mode="json")
            data.setdefault("translation_cache", {})[cache_key] = ti_res
            save_continuous_data(data)
            return {"translated_data": ti_res, "from_cache": False}

        translated_ti = dict(cached_ti)
        translated_ti["language"] = target_language
        translated_ti["strategy_adherence_explanation"] = _translate_phrase(
            translated_ti.get("strategy_adherence_explanation", ""), target_language
        )
        translated_ti["entry_quality_assessment"] = _translate_phrase(
            translated_ti.get("entry_quality_assessment", ""), target_language
        )
        translated_ti["management_quality_assessment"] = _translate_phrase(
            translated_ti.get("management_quality_assessment", ""), target_language
        )
        translated_ti["exit_quality_assessment"] = _translate_phrase(
            translated_ti.get("exit_quality_assessment", ""), target_language
        )
        translated_ti["strengths"] = [_translate_phrase(s, target_language) for s in translated_ti.get("strengths", [])]
        translated_ti["process_violations"] = [_translate_phrase(v, target_language) for v in translated_ti.get("process_violations", [])]
        translated_ti["actionable_steps"] = [_translate_phrase(a, target_language) for a in translated_ti.get("actionable_steps", [])]
        translated_ti["facts"] = [_translate_phrase(f, target_language) for f in translated_ti.get("facts", [])]
        translated_ti["hypotheses"] = [_translate_phrase(h, target_language) for h in translated_ti.get("hypotheses", [])]
        translated_ti["recommendations"] = [_translate_phrase(r, target_language) for r in translated_ti.get("recommendations", [])]

        data["translation_cache"][cache_key] = translated_ti
        save_continuous_data(data)
        return {"translated_data": translated_ti, "from_cache": False}

    raise HTTPException(status_code=400, detail=f"Unsupported content_type: {content_type}")

def get_deep_dive_cache(idea_id: int, expected_source: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """
    Retrieves deep dive AI report from cache, verifying that the report's trade_source
    matches expected_source (prevents cross-source contamination).
    """
    data = load_continuous_data()
    cached = data.get("deep_dive_cache", {}).get(str(idea_id))
    if not cached:
        return None
    if expected_source and expected_source != "all":
        cached_src = cached.get("trade_source")
        if cached_src and cached_src != expected_source:
            return None
    return cached

def set_deep_dive_cache(idea_id: int, result: Dict[str, Any], trade_source: Optional[str] = None) -> None:
    data = load_continuous_data()
    if trade_source:
        result["trade_source"] = trade_source
    data.setdefault("deep_dive_cache", {})[str(idea_id)] = result
    save_continuous_data(data)
