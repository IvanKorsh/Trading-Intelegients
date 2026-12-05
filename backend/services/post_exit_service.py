import json
from datetime import datetime, timezone, timedelta, date, time
from typing import List, Dict, Any, Optional
from zoneinfo import ZoneInfo
from sqlalchemy.orm import Session
from sqlalchemy import inspect

from backend.models.trade import Execution, TradingIdea
from backend.models.account import Account
from backend.models.post_exit import PostExitReview
from backend.services.post_exit.provider import BinanceMarketDataProvider, Candle, MarketDataResult
from backend.services.post_exit.analyzer import (
    PostExitAnalysisInput,
    PostExitAnalysisOutput,
    analyze_post_exit,
    validate_analysis_parameters,
)
from backend.services.provenance_service import get_execution_ids_for_source

provider = BinanceMarketDataProvider()


def parse_execution_exit_datetime(
    ex: Execution,
    custom_date_str: Optional[str] = None,
    custom_time_str: Optional[str] = None
) -> Optional[datetime]:
    """
    Constructs exact UTC datetime for the execution exit.
    STRICT RULE: If either exit_date or exit_time is missing from both Execution
    and explicit user inputs, returns None.
    Never substitutes created_at, idea date, 12:00, or entry date.
    """
    target_date = ex.exit_date
    if not target_date and custom_date_str:
        try:
            target_date = date.fromisoformat(custom_date_str.strip())
        except Exception:
            target_date = None

    time_str = ""
    if ex.exit_time:
        time_str = str(ex.exit_time).strip()
    elif custom_time_str:
        time_str = custom_time_str.strip()

    if not target_date or not time_str:
        return None

    try:
        parts = time_str.split(":")
        hour = int(parts[0])
        minute = int(parts[1])
        second = int(parts[2]) if len(parts) > 2 else 0

        # Parse local time in Europe/Kyiv (or execution timezone) and convert to UTC
        tz_name = ex.timezone or "Europe/Kyiv"
        kyiv_tz = ZoneInfo(tz_name)
        local_dt = datetime(
            target_date.year,
            target_date.month,
            target_date.day,
            hour,
            minute,
            second,
            tzinfo=kyiv_tz
        )
        return local_dt.astimezone(timezone.utc)
    except Exception:
        return None


def is_table_available(db: Session, table_name: str) -> bool:
    try:
        inspector = inspect(db.get_bind())
        return table_name in inspector.get_table_names()
    except Exception:
        return False


def get_post_exit_candidates(db: Session) -> List[Dict[str, Any]]:
    """
    Returns list of Native BTCUSDT executions and their Post-Exit Intelligence status.
    Strictly read-only; does not modify any trade records.
    """
    native_ids = get_execution_ids_for_source(db, "native")
    
    query = (
        db.query(Execution, TradingIdea, Account)
        .join(TradingIdea, Execution.idea_id == TradingIdea.id)
        .join(Account, Execution.account_id == Account.id)
        .filter(TradingIdea.instrument.ilike("%BTC%"))
        .filter(Execution.result.notin_(["Open", "Missed"]))
    )

    if native_ids is not None:
        query = query.filter(Execution.id.in_(native_ids))

    results = query.order_by(Execution.id.desc()).all()

    has_table = is_table_available(db, "post_exit_reviews")
    existing_reviews: Dict[int, PostExitReview] = {}
    if has_table:
        revs = db.query(PostExitReview).all()
        existing_reviews = {r.execution_id: r for r in revs}

    now_utc = datetime.now(timezone.utc)
    candidates = []

    for ex, idea, acc in results:
        rev = existing_reviews.get(ex.id)
        exit_dt_utc = parse_execution_exit_datetime(ex)

        if rev:
            status = rev.status
            status_reason = rev.status_reason
            best_r = getattr(rev, "best_r_from_entry", None)
            worst_r = getattr(rev, "worst_r_from_entry", None)
            r_4h = getattr(rev, "r_at_4h_from_entry", None) or rev.r_after_4h
            mfe_r = rev.post_exit_mfe_r
            mae_r = rev.post_exit_mae_r
            summary_uk = rev.summary_uk
            summary_en = rev.summary_en
        elif not exit_dt_utc:
            status = "insufficient_data"
            status_reason = "Відсутній точний час закриття угоди (exit_time). Аналіз не запускається без достовірного часу."
            best_r = None
            worst_r = None
            r_4h = None
            mfe_r = None
            mae_r = None
            summary_uk = None
            summary_en = None
        else:
            window_end = exit_dt_utc + timedelta(hours=4)
            if now_utc < window_end:
                status = "pending"
                mins_left = max(1, int((window_end - now_utc).total_seconds() / 60))
                status_reason = f"Очікування завершення 4-годинного вікна спостереження (~{mins_left} хв)."
            else:
                status = "insufficient_data"
                status_reason = "Потрібні рівні входу (Entry) та Initial SL для математичного R-розрахунку."
            best_r = None
            worst_r = None
            r_4h = None
            mfe_r = None
            mae_r = None
            summary_uk = None
            summary_en = None

        candidates.append({
            "execution_id": ex.id,
            "idea_id": idea.id,
            "symbol": idea.instrument,
            "direction": ex.direction,
            "account_id": acc.id,
            "account_name": acc.name,
            "exit_date": str(ex.exit_date) if ex.exit_date else None,
            "exit_time": ex.exit_time,
            "exit_reason": ex.exit_reason,
            "result": ex.result,
            "realized_r": ex.realized_r,
            "planned_rr": ex.planned_rr,
            "status": status,
            "status_reason": status_reason,
            "best_r_from_entry": best_r,
            "worst_r_from_entry": worst_r,
            "r_at_4h_from_entry": r_4h,
            "r_after_4h": r_4h,
            "post_exit_mfe_r": mfe_r,
            "post_exit_mae_r": mae_r,
            "summary_uk": summary_uk,
            "summary_en": summary_en,
            "has_chart_data": bool(rev and rev.candles_json),
            "exit_datetime_utc": exit_dt_utc.isoformat() if exit_dt_utc else None
        })

    return candidates


def run_post_exit_for_execution(
    db: Session,
    execution_id: int,
    entry_price: Optional[float] = None,
    initial_sl: Optional[float] = None,
    planned_tp: Optional[float] = None,
    actual_exit_price: Optional[float] = None,
    custom_exit_date: Optional[str] = None,
    custom_exit_time: Optional[str] = None,
    mock_candles: Optional[List[Candle]] = None
) -> Dict[str, Any]:
    """
    Executes or previews Post-Exit Intelligence analysis for a single execution.
    Strictly isolated: does not alter Execution records or production database structure.
    """
    item = (
        db.query(Execution, TradingIdea, Account)
        .join(TradingIdea, Execution.idea_id == TradingIdea.id)
        .join(Account, Execution.account_id == Account.id)
        .filter(Execution.id == execution_id)
        .first()
    )
    if not item:
        raise ValueError(f"Execution #{execution_id} not found")

    ex, idea, acc = item
    exit_dt_utc = parse_execution_exit_datetime(
        ex,
        custom_date_str=custom_exit_date,
        custom_time_str=custom_exit_time
    )

    if not exit_dt_utc:
        return {
            "execution_id": ex.id,
            "symbol": idea.instrument,
            "direction": ex.direction,
            "status": "insufficient_data",
            "status_reason": "Відсутній точний час закриття угоди (exit_time).",
            "candles": [],
            "best_r_from_entry": None,
            "worst_r_from_entry": None,
            "r_at_4h_from_entry": None,
            "post_exit_mfe_r": None,
            "post_exit_mae_r": None,
            "r_after_4h": None,
        }

    # Check for existing review or provided prices
    has_table = is_table_available(db, "post_exit_reviews")
    existing_rev = db.query(PostExitReview).filter(PostExitReview.execution_id == execution_id).first() if has_table else None

    act_entry_price = entry_price if entry_price is not None else (existing_rev.entry_price if existing_rev else None)
    act_initial_sl = initial_sl if initial_sl is not None else (existing_rev.initial_sl if existing_rev else None)
    act_planned_tp = planned_tp if planned_tp is not None else (existing_rev.planned_tp if existing_rev else None)
    act_exit_price = actual_exit_price if actual_exit_price is not None else (existing_rev.actual_exit_price if existing_rev else None)

    if act_entry_price is None or act_initial_sl is None:
        return {
            "execution_id": ex.id,
            "symbol": idea.instrument,
            "direction": ex.direction,
            "status": "insufficient_data",
            "status_reason": "Для розрахунку необхідні ціна входу (Entry Price) та початковий Stop Loss.",
            "candles": [],
            "best_r_from_entry": None,
            "worst_r_from_entry": None,
            "r_at_4h_from_entry": None,
            "post_exit_mfe_r": None,
            "post_exit_mae_r": None,
            "r_after_4h": None,
        }

    # Parameter validation
    is_valid, err_uk, err_en = validate_analysis_parameters(
        ex.direction,
        act_entry_price,
        act_initial_sl,
        act_exit_price
    )
    if not is_valid:
        return {
            "execution_id": ex.id,
            "symbol": idea.instrument,
            "direction": ex.direction,
            "status": "insufficient_data",
            "status_reason": err_uk,
            "candles": [],
            "best_r_from_entry": None,
            "worst_r_from_entry": None,
            "r_at_4h_from_entry": None,
            "post_exit_mfe_r": None,
            "post_exit_mae_r": None,
            "r_after_4h": None,
        }

    # Fetch 4-hour candles from Binance plus 30 mins prior to exit for chart context
    context_start = exit_dt_utc - timedelta(minutes=30)
    window_end = exit_dt_utc + timedelta(hours=4, minutes=2)

    market_res = provider.fetch_candles(
        symbol=idea.instrument,
        interval="1m",
        start_dt=context_start,
        end_dt=window_end,
        mock_candles=mock_candles
    )

    analysis_input = PostExitAnalysisInput(
        execution_id=ex.id,
        symbol=idea.instrument,
        direction=ex.direction,
        entry_price=act_entry_price,
        initial_sl=act_initial_sl,
        planned_tp=act_planned_tp,
        planned_rr=ex.planned_rr,
        actual_exit_price=act_exit_price,
        exit_datetime_utc=exit_dt_utc,
        exit_reason=ex.exit_reason
    )

    analysis_output = analyze_post_exit(analysis_input, market_res)

    candles_dict_list = [c.model_dump() for c in market_res.candles]
    candles_json_str = json.dumps(candles_dict_list)

    # Only persist if table exists in database (does not execute DDL or modify executions)
    if has_table:
        if not existing_rev:
            existing_rev = PostExitReview(
                execution_id=ex.id,
                symbol=idea.instrument,
                direction=ex.direction,
                entry_price=act_entry_price,
                initial_sl=act_initial_sl,
                planned_tp=act_planned_tp,
                actual_exit_price=act_exit_price,
                exit_time_utc=exit_dt_utc,
                window_end_utc=analysis_output.window_end_utc,
                provider="binance_spot",
                provider_symbol="BTCUSDT",
                timeframe="1m"
            )
            db.add(existing_rev)

        existing_rev.status = analysis_output.status
        existing_rev.status_reason = analysis_output.status_reason
        existing_rev.entry_price = act_entry_price
        existing_rev.initial_sl = act_initial_sl
        existing_rev.planned_tp = analysis_output.planned_tp
        existing_rev.actual_exit_price = act_exit_price
        if hasattr(existing_rev, "best_r_from_entry"):
            existing_rev.best_r_from_entry = analysis_output.best_r_from_entry
        if hasattr(existing_rev, "worst_r_from_entry"):
            existing_rev.worst_r_from_entry = analysis_output.worst_r_from_entry
        if hasattr(existing_rev, "r_at_4h_from_entry"):
            existing_rev.r_at_4h_from_entry = analysis_output.r_at_4h_from_entry
        existing_rev.post_exit_mfe_r = analysis_output.post_exit_mfe_r
        existing_rev.post_exit_mae_r = analysis_output.post_exit_mae_r
        existing_rev.r_after_4h = analysis_output.r_after_4h
        existing_rev.tp_reached = analysis_output.tp_reached
        existing_rev.sl_reached = analysis_output.sl_reached
        existing_rev.return_to_entry = analysis_output.return_to_entry
        existing_rev.tp_reached_time_utc = analysis_output.tp_reached_time_utc
        existing_rev.sl_reached_time_utc = analysis_output.sl_reached_time_utc
        existing_rev.return_to_entry_time_utc = analysis_output.return_to_entry_time_utc
        existing_rev.order_ambiguous = analysis_output.order_ambiguous
        existing_rev.summary_uk = analysis_output.summary_uk
        existing_rev.summary_en = analysis_output.summary_en
        existing_rev.candles_json = candles_json_str
        existing_rev.last_analyzed_at = datetime.now(timezone.utc)

        db.commit()
        db.refresh(existing_rev)

    res_dict = analysis_output.model_dump()
    res_dict["candles"] = candles_dict_list
    res_dict["account_name"] = acc.name
    res_dict["exit_reason"] = ex.exit_reason
    res_dict["realized_r"] = ex.realized_r
    res_dict["provider_label"] = "Binance Spot · BTCUSDT · 1m"
    return res_dict
