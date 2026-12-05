import json
import copy
import time
from typing import Optional, List, Dict, Any, Tuple
from datetime import date
from sqlalchemy.orm import Session
from sqlalchemy import select, and_, or_, func

from backend.config import is_test_environment
from backend.models.trade import TradingIdea, Execution
from backend.models.account import Account
from backend.models.catalogs import Strategy, SetupFactor, idea_factors
from backend.models.import_batch import ImportRecord
from backend.services.analytics.effective_date import (
    resolve_effective_analytics_date,
    get_effective_date_sql_expressions,
)
from backend.services.analytics.metrics_engine import (
    calculate_core_financial_metrics,
    calculate_edge_concentration,
)
from backend.services.analytics.timeseries_engine import (
    sort_chronological_records,
    calculate_timeseries_metrics,
)
from backend.services.analytics.calendar_engine import calculate_calendar_daily_and_monthly
from backend.services.analytics.breakdown_engine import (
    calculate_breakdowns,
    _aggregate_group,
    calculate_window_comparisons,
    calculate_mistake_evolution,
    calculate_discipline_vs_performance,
)
from backend.services.provenance_service import get_execution_ids_for_source

# Short-lived in-memory dataset cache to deduplicate parallel dashboard queries (/summary, /timeseries, /calendar, /breakdowns)
_ANALYTICS_DATASET_CACHE: Dict[Tuple, Tuple[float, Dict[str, Any]]] = {}
_ANALYTICS_CACHE_TTL_SEC = 2.5


def query_analytics_dataset(
    db: Session,
    account_id: Optional[int] = None,
    instrument: Optional[str] = None,
    strategy_id: Optional[int] = None,
    factor_id: Optional[int] = None,
    direction: Optional[str] = None,
    trading_session: Optional[str] = None,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    date_mode: str = "exit",  # 'exit' or 'entry'
    idea_aggregation: str = "primary",  # 'primary' or 'mean'
    trade_source: str = "all",  # 'native', 'all', or 'imported'
) -> Dict[str, Any]:
    """
    Central database query for analytics with standardized filtering and two-tier analytics.
    Excludes pagination so sample sizes and aggregates are 100% accurate.
    """
    cache_key = None
    if not is_test_environment() and not db.new and not db.dirty and not db.deleted:
        try:
            exec_cnt, max_exec_upd = db.query(func.count(Execution.id), func.max(Execution.updated_at)).one()
            idea_cnt, max_idea_upd = db.query(func.count(TradingIdea.id), func.max(TradingIdea.updated_at)).one()
            cache_key = (
                exec_cnt,
                str(max_exec_upd),
                idea_cnt,
                str(max_idea_upd),
                account_id,
                (instrument or "").upper(),
                strategy_id,
                factor_id,
                direction,
                trading_session,
                str(start_date),
                str(end_date),
                date_mode,
                idea_aggregation,
                trade_source,
            )
            cached_entry = _ANALYTICS_DATASET_CACHE.get(cache_key)
            if cached_entry is not None:
                ts, cached_data = cached_entry
                if time.time() - ts <= _ANALYTICS_CACHE_TTL_SEC:
                    return copy.deepcopy(cached_data)
        except Exception:
            cache_key = None
    # 1. Base query joining Execution, TradingIdea, Account, and ImportRecord provenance
    eff_exit_expr, date_source_expr = get_effective_date_sql_expressions()
    query = (
        db.query(
            Execution,
            TradingIdea,
            Account.name.label("account_name"),
            ImportRecord.id.label("import_record_id")
        )
        .join(TradingIdea, Execution.idea_id == TradingIdea.id)
        .outerjoin(Account, Execution.account_id == Account.id)
        .outerjoin(
            ImportRecord,
            and_(
                or_(
                    ImportRecord.created_execution_id == Execution.id,
                    and_(
                        ImportRecord.created_idea_id == Execution.idea_id,
                        ImportRecord.created_execution_id.is_(None)
                    )
                ),
                ImportRecord.status == "imported"
            )
        )
    )

    # 2. Apply Filters
    # Trade Source Provenance Filter
    target_exec_ids = get_execution_ids_for_source(db, trade_source)
    if target_exec_ids is not None:
        query = query.filter(Execution.id.in_(target_exec_ids))

    if account_id is not None:
        query = query.filter(Execution.account_id == account_id)

    if instrument:
        query = query.filter(TradingIdea.instrument == instrument.upper())

    if strategy_id is not None:
        query = query.filter(TradingIdea.strategy_id == strategy_id)

    if factor_id is not None:
        # Join M:N idea_factors
        query = query.filter(
            TradingIdea.id.in_(
                select(idea_factors.c.idea_id).where(idea_factors.c.factor_id == factor_id)
            )
        )

    if direction and direction != "All":
        query = query.filter(Execution.direction == direction)

    if trading_session and trading_session != "All":
        query = query.filter(
            Execution.trading_session == trading_session,
            Execution.entry_time_source.in_(["confirmed", "manual"])
        )

    # Date filtering: use effective exit date for 'exit' mode
    target_date_col = eff_exit_expr if date_mode == "exit" else Execution.entry_date
    if start_date:
        query = query.filter(target_date_col >= start_date)
    if end_date:
        query = query.filter(target_date_col <= end_date)

    rows = query.all()

    # Query Strategy Names mapping
    strategies = {s.id: s.name for s in db.query(Strategy).all()}

    # Query Factors Mapping: idea_id -> list of factors
    idea_ids_in_sample = list({r[1].id for r in rows})
    factor_mapping: Dict[int, List[Dict[str, Any]]] = {}
    if idea_ids_in_sample:
        factor_links = (
            db.query(idea_factors.c.idea_id, SetupFactor.id, SetupFactor.name, SetupFactor.category)
            .join(SetupFactor, idea_factors.c.factor_id == SetupFactor.id)
            .filter(idea_factors.c.idea_id.in_(idea_ids_in_sample))
            .all()
        )
        for i_id, f_id, f_name, f_cat in factor_links:
            factor_mapping.setdefault(i_id, []).append({
                "id": f_id, "name": f_name, "category": f_cat
            })

    # Total Ideas in DB or Filtered
    total_ideas_count = len(idea_ids_in_sample)
    missed_ideas_count = 0

    execution_records = []
    closed_records = []
    open_count = 0
    missed_count = 0
    null_r_count = 0

    for exec_obj, idea_obj, acc_name, imp_rec_id in rows:
        tags = []
        if exec_obj.management_tags:
            try:
                tags = json.loads(exec_obj.management_tags)
            except Exception:
                tags = []

        rec = {
            "id": exec_obj.id,
            "idea_id": exec_obj.idea_id,
            "account_id": exec_obj.account_id,
            "account_name": acc_name or f"Account #{exec_obj.account_id}",
            "direction": exec_obj.direction,
            "entry_date": exec_obj.entry_date,
            "entry_time": exec_obj.entry_time,
            "exit_date": exec_obj.exit_date,
            "exit_time": exec_obj.exit_time,
            "timezone": exec_obj.timezone,
            "trading_session": exec_obj.trading_session,
            "entry_time_source": exec_obj.entry_time_source,
            "actual_risk_pct": exec_obj.actual_risk_pct,
            "target_pct": exec_obj.target_pct,
            "realized_r": exec_obj.realized_r,
            "planned_rr": exec_obj.planned_rr,
            "calculated_pnl_pct": exec_obj.calculated_pnl_pct,
            "pnl_amount": exec_obj.pnl_amount,
            "result": exec_obj.result,
            "discipline_entry": exec_obj.discipline_entry,
            "discipline_management": exec_obj.discipline_management,
            "discipline_exit": exec_obj.discipline_exit,
            "management_tags": tags,
            "instrument": idea_obj.instrument,
            "instrument_category": idea_obj.instrument_category,
            "strategy_id": idea_obj.strategy_id,
            "strategy_name": strategies.get(idea_obj.strategy_id),
            "strategy_version": idea_obj.strategy_version,
            "idea_status": idea_obj.status,
        }

        # Resolve Effective Analytics Date
        is_imported = (imp_rec_id is not None)
        eff_date, eff_source = resolve_effective_analytics_date(
            exit_date=exec_obj.exit_date,
            entry_date=exec_obj.entry_date,
            is_imported=is_imported,
            result=exec_obj.result,
            idea_status=idea_obj.status,
            realized_r=exec_obj.realized_r,
            exit_date_source=getattr(exec_obj, "exit_date_source", None),
        )
        rec["effective_date"] = eff_date
        rec["effective_date_source"] = eff_source
        rec["is_imported"] = is_imported

        execution_records.append(rec)

        if rec["result"] in ("Win", "Lose", "BE"):
            if rec["realized_r"] is not None:
                closed_records.append(rec)
            else:
                null_r_count += 1
        elif rec["result"] == "Open" or rec["idea_status"] in ("open", "in_progress", "planned"):
            open_count += 1
        elif rec["result"] == "Missed" or rec["idea_status"] in ("missed", "cancelled"):
            missed_count += 1
            missed_ideas_count += 1
        elif rec["result"] == "Unspecified":
            if rec["realized_r"] is not None:
                closed_records.append(rec)
            else:
                null_r_count += 1

    with_actual_exit_date = sum(1 for r in closed_records if r.get("effective_date_source") == "exit_date")
    with_fallback_date = sum(1 for r in closed_records if r.get("effective_date_source") == "historical_trade_date")
    excluded_no_date = sum(1 for r in closed_records if not r.get("effective_date"))
    closed_executions_count = len(closed_records) + null_r_count

    # Actionable Data Quality Issues: collect specific undated closed executions
    undated_exec_items = []
    for r in closed_records:
        if not r.get("effective_date"):
            undated_exec_items.append({
                "id": r["id"],
                "idea_id": r["idea_id"],
                "account_id": r["account_id"],
                "account_name": r["account_name"],
                "instrument": r["instrument"],
                "direction": r["direction"],
                "result": r["result"],
                "realized_r": r["realized_r"],
                "entry_date": str(r["entry_date"]) if r["entry_date"] else None,
                "issue_type": "missing_exit_date",
            })

    # If a date filter was active and filtered out undated records, query them within the active
    # non-time filter scope (account, trade_source, instrument) so they remain accessible for fixing
    if (start_date or end_date) and not undated_exec_items:
        undated_q = (
            db.query(
                Execution,
                TradingIdea,
                Account.name.label("account_name"),
                ImportRecord.id.label("import_record_id")
            )
            .join(TradingIdea, Execution.idea_id == TradingIdea.id)
            .outerjoin(Account, Execution.account_id == Account.id)
            .outerjoin(
                ImportRecord,
                and_(
                    or_(
                        ImportRecord.created_execution_id == Execution.id,
                        and_(
                            ImportRecord.created_idea_id == Execution.idea_id,
                            ImportRecord.created_execution_id.is_(None)
                        )
                    ),
                    ImportRecord.status == "imported"
                )
            )
            .filter(eff_exit_expr.is_(None))
            .filter(Execution.result.in_(["Win", "Lose", "BE", "Unspecified"]))
            .filter(Execution.realized_r.isnot(None))
        )
        if target_exec_ids is not None:
            undated_q = undated_q.filter(Execution.id.in_(target_exec_ids))
        if account_id is not None:
            undated_q = undated_q.filter(Execution.account_id == account_id)
        if instrument:
            undated_q = undated_q.filter(TradingIdea.instrument == instrument.upper())
        if strategy_id is not None:
            undated_q = undated_q.filter(TradingIdea.strategy_id == strategy_id)
        if direction and direction != "All":
            undated_q = undated_q.filter(Execution.direction == direction)

        for u_exec, u_idea, u_acc, u_imp in undated_q.all():
            undated_exec_items.append({
                "id": u_exec.id,
                "idea_id": u_exec.idea_id,
                "account_id": u_exec.account_id,
                "account_name": u_acc or f"Account #{u_exec.account_id}",
                "instrument": u_idea.instrument,
                "direction": u_exec.direction,
                "result": u_exec.result,
                "realized_r": u_exec.realized_r,
                "entry_date": str(u_exec.entry_date) if u_exec.entry_date else None,
                "issue_type": "missing_exit_date",
            })

    sample_info = {
        "total_ideas": total_ideas_count,
        "total_executions": len(execution_records),
        "closed_executions": closed_executions_count,
        "open_executions": open_count,
        "missed_ideas": missed_ideas_count,
        "eligible_closed_with_r": len(closed_records),
        "excluded_open": open_count,
        "excluded_missed": missed_count,
        "excluded_null_r": null_r_count,
        "excluded_no_exit_date": excluded_no_date,
        "with_actual_exit_date": with_actual_exit_date,
        "with_fallback_date": with_fallback_date,
        "excluded_no_date": excluded_no_date if not (start_date or end_date) else len(undated_exec_items),
        "trade_source": trade_source,
        "is_small_sample": len(closed_records) < 20,
        "undated_executions": undated_exec_items,
    }

    result_dataset = {
        "sample_info": sample_info,
        "execution_records": execution_records,
        "closed_records": closed_records,
        "factor_mapping": factor_mapping,
    }

    if cache_key is not None:
        if len(_ANALYTICS_DATASET_CACHE) > 25:
            _ANALYTICS_DATASET_CACHE.clear()
        _ANALYTICS_DATASET_CACHE[cache_key] = (time.time(), copy.deepcopy(result_dataset))

    return result_dataset


def get_analytics_overview(db: Session, **filters) -> Dict[str, Any]:
    dataset = query_analytics_dataset(db, **filters)
    closed = dataset["closed_records"]

    core_metrics = calculate_core_financial_metrics(closed)
    
    # Chronological metrics (Max Drawdown, Streaks, Recovery Factor)
    chrono_records = sort_chronological_records(closed)
    ts_metrics = calculate_timeseries_metrics(chrono_records)
    
    core_metrics["max_drawdown_r"] = ts_metrics["max_drawdown_r"]
    core_metrics["max_drawdown_formatted"] = ts_metrics["max_drawdown_formatted"]
    core_metrics["recovery_factor"] = ts_metrics["recovery_factor"]
    core_metrics["win_streak"] = ts_metrics["win_streak"]
    core_metrics["loss_streak"] = ts_metrics["loss_streak"]

    # Edge Concentration
    r_list = [r["realized_r"] for r in closed if r.get("realized_r") is not None]
    edge = calculate_edge_concentration(r_list)

    progress = {
        "rolling_expectancy_20": ts_metrics["rolling_expectancy_20"],
        "trend": ts_metrics["rolling_trend"]
    }

    return {
        "sample_info": dataset["sample_info"],
        "core_metrics": core_metrics,
        "edge_concentration": edge,
        "progress_metric": progress,
    }


def get_analytics_performance(db: Session, **filters) -> Dict[str, Any]:
    dataset = query_analytics_dataset(db, **filters)
    closed = dataset["closed_records"]

    chrono_records = sort_chronological_records(closed)
    ts_metrics = calculate_timeseries_metrics(chrono_records)

    return {
        "sample_info": dataset["sample_info"],
        "sorting_rule": "ORDER BY exit_date ASC, COALESCE(exit_time, '23:59:59') ASC, id ASC",
        "equity_curve": ts_metrics["equity_curve"],
        "max_drawdown": ts_metrics["max_drawdown"],
        "rolling_expectancy_series": ts_metrics["rolling_expectancy_series"],
        "rolling_expectancy_series_10": ts_metrics["rolling_expectancy_series_10"],
        "rolling_expectancy_series_50": ts_metrics["rolling_expectancy_series_50"],
        "r_distribution": ts_metrics["r_distribution"]
    }


def get_analytics_calendar(db: Session, year: int, month: int, **filters) -> Dict[str, Any]:
    dataset = query_analytics_dataset(db, **filters)
    closed = dataset["closed_records"]
    cal_data = calculate_calendar_daily_and_monthly(closed, year, month)
    cal_data["sample_info"] = dataset["sample_info"]
    return cal_data


def get_analytics_breakdowns(db: Session, **filters) -> Dict[str, Any]:
    dataset = query_analytics_dataset(db, **filters)
    breakdowns = calculate_breakdowns(
        dataset["execution_records"],
        dataset["factor_mapping"]
    )
    breakdowns["sample_info"] = dataset["sample_info"]

    # QA2-01: Ensure by_account breakdown represents ALL accounts in DB independently,
    # regardless of whether a single account filter was applied to other slices.
    # Other filters (date range, instrument, strategy, etc.) are preserved for consistency.
    all_accounts = db.query(Account).all()
    filters_for_accounts = dict(filters)
    filters_for_accounts["account_id"] = None
    dataset_accounts = query_analytics_dataset(db, **filters_for_accounts)
    acc_execs: Dict[int, List[Dict[str, Any]]] = {}
    for ex in dataset_accounts["execution_records"]:
        aid = ex.get("account_id")
        if aid:
            acc_execs.setdefault(aid, []).append(ex)

    by_account_list = []
    for acc in sorted(all_accounts, key=lambda a: a.id):
        recs = acc_execs.get(acc.id, [])
        if recs:
            item = _aggregate_group(recs, str(acc.id), acc.name)
        else:
            item = {
                "key": str(acc.id),
                "label": acc.name,
                "total_trades": 0,
                "closed_trades": 0,
                "net_r": 0.0,
                "winrate": None,
                "expectancy": None,
                "profit_factor": None,
                "avg_r": None,
                "wins": 0,
                "losses": 0,
                "be": 0,
            }

        # Resolve Prop Challenge Profit Target Progress
        prof = acc.challenge_profile
        init_bal = acc.initial_balance or (prof.account_size if prof else None)
        target_pct = None
        if prof:
            if prof.custom_overrides and "profit_target_pct" in prof.custom_overrides:
                val = prof.custom_overrides["profit_target_pct"]
                if isinstance(val, dict):
                    target_pct = val.get("numeric_value")
            elif prof.applied_rule_version and prof.applied_rule_version.parameters:
                val = prof.applied_rule_version.parameters.get("profit_target_pct")
                if isinstance(val, dict):
                    target_pct = val.get("numeric_value")

        is_personal = acc.account_type in ("Personal Live", "Personal", "Demo")
        if is_personal or not target_pct or target_pct <= 0:
            item["target_status"] = "no_target"
            item["profit_target_pct"] = None
        elif not init_bal or init_bal <= 0:
            item["target_status"] = "insufficient_data"
            item["profit_target_pct"] = target_pct
        elif len(recs) == 0:
            item["target_status"] = "in_progress"
            item["initial_balance"] = init_bal
            item["profit_target_pct"] = target_pct
            item["achieved_profit_pct"] = 0.0
            item["achieved_profit_amount"] = 0.0
            item["target_progress_pct"] = 0.0
            item["remaining_pct_points"] = target_pct
        else:
            tot_dollar = 0.0
            tot_pct = 0.0
            has_missing_finance = False
            for r in recs:
                p_amt = r.get("pnl_amount")
                p_pct = r.get("calculated_pnl_pct")
                if p_amt is not None:
                    tot_dollar += p_amt
                    tot_pct += (p_amt / init_bal) * 100.0
                elif p_pct is not None:
                    tot_pct += p_pct
                    tot_dollar += (p_pct / 100.0) * init_bal
                else:
                    has_missing_finance = True

            if has_missing_finance:
                item["target_status"] = "insufficient_data"
                item["profit_target_pct"] = target_pct
                item["initial_balance"] = init_bal
            else:
                achieved_pct = round(tot_pct, 2)
                achieved_amt = round(tot_dollar, 2)
                item["initial_balance"] = init_bal
                item["profit_target_pct"] = target_pct
                item["achieved_profit_pct"] = achieved_pct
                item["achieved_profit_amount"] = achieved_amt

                if achieved_pct >= target_pct:
                    item["target_status"] = "achieved"
                    item["target_progress_pct"] = 100.0
                    item["remaining_pct_points"] = 0.0
                elif achieved_pct < 0:
                    item["target_status"] = "loss"
                    item["target_progress_pct"] = 0.0
                    item["remaining_pct_points"] = round(target_pct - achieved_pct, 2)
                else:
                    item["target_status"] = "in_progress"
                    item["target_progress_pct"] = round((achieved_pct / target_pct) * 100.0, 1)
                    item["remaining_pct_points"] = round(target_pct - achieved_pct, 2)

        by_account_list.append(item)
    breakdowns["by_account"] = by_account_list

    # Calculate Recent 20 vs Prior 20 Executions comparison
    closed_sorted = sort_chronological_records(dataset["closed_records"])
    if len(closed_sorted) >= 40:
        recent_20 = closed_sorted[-20:]
        prior_20 = closed_sorted[-40:-20]

        r_recent = [r["realized_r"] for r in recent_20 if r.get("realized_r") is not None]
        r_prior = [r["realized_r"] for r in prior_20 if r.get("realized_r") is not None]

        recent_wins = sum(1 for r in r_recent if r > 0)
        recent_losses = sum(1 for r in r_recent if r < 0)
        recent_decided = recent_wins + recent_losses
        recent_wr = round((recent_wins / recent_decided) * 100, 2) if recent_decided > 0 else None

        prior_wins = sum(1 for r in r_prior if r > 0)
        prior_losses = sum(1 for r in r_prior if r < 0)
        prior_decided = prior_wins + prior_losses
        prior_wr = round((prior_wins / prior_decided) * 100, 2) if prior_decided > 0 else None

        recent_net_r = round(sum(r_recent), 2)
        prior_net_r = round(sum(r_prior), 2)

        recent_exp = round(recent_net_r / len(r_recent), 4) if r_recent else None
        prior_exp = round(prior_net_r / len(r_prior), 4) if r_prior else None

        delta_exp = round(recent_exp - prior_exp, 4) if (recent_exp is not None and prior_exp is not None) else None

        breakdowns["recent_vs_prior"] = {
            "eligible": True,
            "recent_20_net_r": recent_net_r,
            "recent_20_exp": recent_exp,
            "recent_20_winrate": recent_wr,
            "prior_20_net_r": prior_net_r,
            "prior_20_exp": prior_exp,
            "prior_20_winrate": prior_wr,
            "delta_exp": delta_exp
        }
    else:
        breakdowns["recent_vs_prior"] = {
            "eligible": False,
            "recent_20_net_r": None,
            "recent_20_exp": None,
            "recent_20_winrate": None,
            "prior_20_net_r": None,
            "prior_20_exp": None,
            "prior_20_winrate": None,
            "delta_exp": None
        }

    # Performance Evolution additions
    breakdowns["window_comparisons"] = calculate_window_comparisons(closed_sorted)
    breakdowns["mistake_evolution"] = calculate_mistake_evolution(closed_sorted)
    breakdowns["discipline_vs_performance"] = calculate_discipline_vs_performance(dataset["execution_records"])

    return breakdowns
