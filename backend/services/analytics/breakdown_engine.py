from typing import List, Dict, Any, Optional
from backend.services.calculation_service import classify_financial_result

def _aggregate_group(records: List[Dict[str, Any]], key: str, label: str) -> Dict[str, Any]:
    closed = len(records)
    valid_count = 0
    sum_valid_r = 0.0
    wins = 0
    losses = 0
    be = 0
    gross_win = 0.0
    gross_loss = 0.0

    for r in records:
        r_val = r.get("realized_r")
        res = r.get("result")

        if r_val is not None:
            valid_count += 1
            sum_valid_r += r_val
            if r_val > 0.001:
                gross_win += r_val
                wins += 1
            elif r_val < -0.001:
                gross_loss += -r_val
                losses += 1
            else:
                be += 1
        else:
            if res == "Win":
                wins += 1
            elif res == "Lose":
                losses += 1
            elif res == "BE":
                be += 1

    net_r = round(sum_valid_r, 2)
    decided = wins + losses
    winrate = round((wins / decided) * 100, 2) if decided > 0 else None
    exp = round(net_r / valid_count, 4) if valid_count > 0 else None
    avg_r = round(net_r / valid_count, 2) if valid_count > 0 else None
    pf = round(gross_win / gross_loss, 2) if gross_loss > 0 else None

    return {
        "key": str(key),
        "label": label,
        "total_trades": len(records),
        "closed_trades": closed,
        "net_r": net_r,
        "winrate": winrate,
        "expectancy": exp,
        "profit_factor": pf,
        "avg_r": avg_r,
        "wins": wins,
        "losses": losses,
        "be": be
    }


def calculate_breakdowns(
    execution_records: List[Dict[str, Any]],
    factor_mapping: Optional[Dict[int, List[Dict[str, Any]]]] = None  # idea_id -> list of factors
) -> Dict[str, Any]:
    """
    Computes slices across dimensions:
    - by_account
    - by_instrument
    - by_category
    - by_direction
    - by_session (excludes auto/unconfirmed time per reliability rule)
    - by_weekday (Monday - Sunday)
    - by_entry_hour (00:00 to 23:00, strictly confirmed/manual)
    - by_strategy
    - by_factor
    - by_risk_tier (< 0.5%, 0.5% - 1.0%, 1.0% - 1.5%, > 1.5%)
    - by_management_tag
    - by_month
    - discipline_matrix (entry, management, exit)
    - sl_be_comparison
    - planned_vs_realized
    - data_completeness
    """
    groups_acc: Dict[int, List[Dict[str, Any]]] = {}
    groups_inst: Dict[str, List[Dict[str, Any]]] = {}
    groups_cat: Dict[str, List[Dict[str, Any]]] = {}
    groups_dir: Dict[str, List[Dict[str, Any]]] = {}
    groups_sess: Dict[str, List[Dict[str, Any]]] = {}
    groups_weekday: Dict[int, List[Dict[str, Any]]] = {}
    groups_hour: Dict[int, List[Dict[str, Any]]] = {}
    groups_strat: Dict[str, List[Dict[str, Any]]] = {}
    groups_factor: Dict[str, List[Dict[str, Any]]] = {}
    groups_risk_tier: Dict[str, List[Dict[str, Any]]] = {}
    groups_tag: Dict[str, List[Dict[str, Any]]] = {}
    groups_month: Dict[str, List[Dict[str, Any]]] = {}

    discipline_cells_entry = {
        ("followed", "Win"): {"count": 0, "net_r": 0.0},
        ("followed", "Lose"): {"count": 0, "net_r": 0.0},
        ("followed", "BE"): {"count": 0, "net_r": 0.0},
        ("deviated", "Win"): {"count": 0, "net_r": 0.0},
        ("deviated", "Lose"): {"count": 0, "net_r": 0.0},
        ("deviated", "BE"): {"count": 0, "net_r": 0.0},
    }

    discipline_cells_mgmt = {
        ("followed", "Win"): {"count": 0, "net_r": 0.0},
        ("followed", "Lose"): {"count": 0, "net_r": 0.0},
        ("followed", "BE"): {"count": 0, "net_r": 0.0},
        ("deviated", "Win"): {"count": 0, "net_r": 0.0},
        ("deviated", "Lose"): {"count": 0, "net_r": 0.0},
        ("deviated", "BE"): {"count": 0, "net_r": 0.0},
    }

    discipline_cells_exit = {
        ("followed", "Win"): {"count": 0, "net_r": 0.0},
        ("followed", "Lose"): {"count": 0, "net_r": 0.0},
        ("followed", "BE"): {"count": 0, "net_r": 0.0},
        ("deviated", "Win"): {"count": 0, "net_r": 0.0},
        ("deviated", "Lose"): {"count": 0, "net_r": 0.0},
        ("deviated", "BE"): {"count": 0, "net_r": 0.0},
    }

    # SL moved to BE tracking
    sl_be_stats = {
        "total_sl_moved_to_be": 0,
        "ended_in_be_0r": 0,
        "ended_in_win": 0,
        "ended_in_loss": 0,
        "net_r": 0.0,
    }

    # Data completeness tracking
    completeness = {
        "total_executions": len(execution_records),
        "with_confirmed_time": 0,
        "with_entry_time": 0,
        "with_exit_time": 0,
        "with_planned_rr": 0,
        "with_management_tags": 0,
        "with_entry_discipline": 0,
        "with_management_discipline": 0,
        "with_exit_discipline": 0,
    }

    planned_vs_realized_list = []
    unverified_time_count = 0

    factor_map = factor_mapping or {}

    weekday_names = ["Понеділок", "Вівторок", "Середа", "Четвер", "П'ятниця", "Субота", "Неділя"]

    for ex in execution_records:
        r_val = ex.get("realized_r", 0.0) or 0.0
        source = ex.get("entry_time_source")
        has_verified_time = source in ("confirmed", "manual")
        entry_time = ex.get("entry_time")

        if not has_verified_time:
            unverified_time_count += 1
        else:
            completeness["with_confirmed_time"] += 1

        if entry_time:
            completeness["with_entry_time"] += 1
        if ex.get("exit_time"):
            completeness["with_exit_time"] += 1
        if ex.get("planned_rr") is not None:
            completeness["with_planned_rr"] += 1
        if ex.get("management_tags"):
            completeness["with_management_tags"] += 1
        if ex.get("discipline_entry") in ("followed", "deviated"):
            completeness["with_entry_discipline"] += 1
        if ex.get("discipline_management") in ("followed", "deviated"):
            completeness["with_management_discipline"] += 1
        if ex.get("discipline_exit") in ("followed", "deviated"):
            completeness["with_exit_discipline"] += 1

        # By Account
        acc_id = ex.get("account_id") or 0
        groups_acc.setdefault(acc_id, []).append(ex)

        # By Instrument
        inst = ex.get("instrument") or "UNKNOWN"
        groups_inst.setdefault(inst, []).append(ex)

        # By Category
        cat = ex.get("instrument_category") or "Forex"
        groups_cat.setdefault(cat, []).append(ex)

        # By Direction
        direc = ex.get("direction") or "Long"
        groups_dir.setdefault(direc, []).append(ex)

        # By Session (Reliability rule: exclude 'auto' and 'legacy_unverified' entry_time_source)
        session = ex.get("trading_session")
        if session and has_verified_time:
            groups_sess.setdefault(session, []).append(ex)

        # By Weekday (based on entry_date)
        e_date = ex.get("entry_date")
        if e_date:
            try:
                wd = e_date.weekday() if hasattr(e_date, "weekday") else int(str(e_date).split("-")[2]) % 7
                groups_weekday.setdefault(wd, []).append(ex)
            except Exception:
                pass

        # By Entry Hour (strictly verified entry_time)
        if entry_time and has_verified_time:
            try:
                hour = int(entry_time.split(":")[0])
                groups_hour.setdefault(hour, []).append(ex)
            except Exception:
                pass

        # By Strategy
        strat = ex.get("strategy_name") or ex.get("strategy_version") or "No Strategy"
        groups_strat.setdefault(strat, []).append(ex)

        # By Factor (idea level association)
        idea_id = ex.get("idea_id")
        if idea_id in factor_map:
            for f in factor_map[idea_id]:
                f_name = f.get("name") or "Unnamed Factor"
                groups_factor.setdefault(f_name, []).append(ex)

        # By Risk Tier
        risk = ex.get("actual_risk_pct") or 0.0
        if risk < 0.5:
            tier_key = "< 0.5% (Консервативний)"
        elif risk <= 1.0:
            tier_key = "0.5% - 1.0% (Стандартний)"
        elif risk <= 1.5:
            tier_key = "1.0% - 1.5% (Помірний)"
        else:
            tier_key = "> 1.5% (Агресивний)"
        groups_risk_tier.setdefault(tier_key, []).append(ex)

        # Planned vs Realized comparison item
        res = ex.get("result")
        if ex.get("realized_r") is not None and res in ("Win", "Lose", "BE"):
            planned_vs_realized_list.append({
                "execution_id": ex.get("id"),
                "instrument": inst,
                "planned_rr": ex.get("planned_rr"),
                "realized_r": r_val,
                "result": res
            })

        # By Management Tag
        tags = ex.get("management_tags") or []
        has_sl_be_tag = False
        for t in tags:
            groups_tag.setdefault(t, []).append(ex)
            if "BE" in t or "Break Even" in t or "Stop to BE" in t or "SL moved to BE" in t:
                has_sl_be_tag = True

        # SL moved to BE comparison
        if has_sl_be_tag:
            sl_be_stats["total_sl_moved_to_be"] += 1
            classified = classify_financial_result(r_val)
            if classified == "BE":
                sl_be_stats["ended_in_be_0r"] += 1
            elif classified == "Win":
                sl_be_stats["ended_in_win"] += 1
            elif classified == "Lose":
                sl_be_stats["ended_in_loss"] += 1

        # By Month (Monthly Performance based on effective analytics date)
        eff_date = ex.get("effective_date") or ex.get("exit_date")
        if eff_date:
            m_key = str(eff_date)[:7]  # YYYY-MM
            groups_month.setdefault(m_key, []).append(ex)

        # Discipline Matrix (3 Phases: Entry, Management, Exit)
        disc_entry = ex.get("discipline_entry")
        if disc_entry in ("followed", "deviated") and res in ("Win", "Lose", "BE"):
            discipline_cells_entry[(disc_entry, res)]["count"] += 1
            discipline_cells_entry[(disc_entry, res)]["net_r"] += r_val

        disc_mgmt = ex.get("discipline_management")
        if disc_mgmt in ("followed", "deviated") and res in ("Win", "Lose", "BE"):
            discipline_cells_mgmt[(disc_mgmt, res)]["count"] += 1
            discipline_cells_mgmt[(disc_mgmt, res)]["net_r"] += r_val

        disc_exit = ex.get("discipline_exit")
        if disc_exit in ("followed", "deviated") and res in ("Win", "Lose", "BE"):
            discipline_cells_exit[(disc_exit, res)]["count"] += 1
            discipline_cells_exit[(disc_exit, res)]["net_r"] += r_val

    # Build outputs
    by_acc = [_aggregate_group(recs, acc_id, recs[0].get("account_name", f"Account #{acc_id}")) for acc_id, recs in sorted(groups_acc.items())]
    by_inst = [_aggregate_group(recs, inst, inst) for inst, recs in sorted(groups_inst.items(), key=lambda x: -len(x[1]))]
    by_cat = [_aggregate_group(recs, cat, cat) for cat, recs in sorted(groups_cat.items())]
    by_dir = [_aggregate_group(recs, d, d) for d, recs in sorted(groups_dir.items())]
    by_sess = [_aggregate_group(recs, s, s) for s, recs in sorted(groups_sess.items())]
    
    by_weekday = [
        _aggregate_group(groups_weekday[wd], str(wd), weekday_names[wd])
        for wd in range(7)
        if wd in groups_weekday
    ]

    by_hour = [
        _aggregate_group(groups_hour[h], f"{h:02d}:00", f"{h:02d}:00")
        for h in range(24)
        if h in groups_hour
    ]

    by_strat = [_aggregate_group(recs, s, s) for s, recs in sorted(groups_strat.items(), key=lambda x: -len(x[1]))]
    by_fact = [_aggregate_group(recs, f, f) for f, recs in sorted(groups_factor.items(), key=lambda x: -len(x[1]))]
    by_risk = [_aggregate_group(recs, t, t) for t, recs in sorted(groups_risk_tier.items())]
    by_tags = [_aggregate_group(recs, t, t) for t, recs in sorted(groups_tag.items(), key=lambda x: -len(x[1]))]
    by_month = [_aggregate_group(recs, m, m) for m, recs in sorted(groups_month.items())]

    disc_matrix_entry = [
        {"discipline_status": st, "result_type": res, "count": data["count"], "net_r": round(data["net_r"], 2)}
        for (st, res), data in discipline_cells_entry.items()
    ]

    disc_matrix_mgmt = [
        {"discipline_status": st, "result_type": res, "count": data["count"], "net_r": round(data["net_r"], 2)}
        for (st, res), data in discipline_cells_mgmt.items()
    ]

    disc_matrix_exit = [
        {"discipline_status": st, "result_type": res, "count": data["count"], "net_r": round(data["net_r"], 2)}
        for (st, res), data in discipline_cells_exit.items()
    ]

    sl_be_stats["net_r"] = round(sl_be_stats["net_r"], 2)

    return {
        "by_account": by_acc,
        "by_instrument": by_inst,
        "by_category": by_cat,
        "by_direction": by_dir,
        "by_session": by_sess,
        "by_weekday": by_weekday,
        "by_entry_hour": by_hour,
        "by_strategy": by_strat,
        "by_factor": by_fact,
        "by_risk_tier": by_risk,
        "by_management_tag": by_tags,
        "by_month": by_month,
        "discipline_matrix": disc_matrix_entry,
        "discipline_matrix_management": disc_matrix_mgmt,
        "discipline_matrix_exit": disc_matrix_exit,
        "sl_be_comparison": sl_be_stats,
        "planned_vs_realized": planned_vs_realized_list,
        "recent_vs_prior": None,  # Computed in analytics_service based on sorted chronological closed trades
        "data_completeness": completeness,
        "unverified_time_count": unverified_time_count
    }


def calculate_window_block_metrics(records: List[Dict[str, Any]]) -> Dict[str, Any]:
    valid_r = [r["realized_r"] for r in records if r.get("realized_r") is not None]
    sample_size = len(valid_r)
    if sample_size == 0:
        return {
            "sample_size": 0,
            "net_r": None,
            "expectancy": None,
            "winrate": None,
            "profit_factor": None,
            "wins": 0,
            "losses": 0,
            "be": 0,
        }

    net_r = round(sum(valid_r), 2)
    wins = sum(1 for r in valid_r if r > 0.001)
    losses = sum(1 for r in valid_r if r < -0.001)
    be = sum(1 for r in valid_r if -0.001 <= r <= 0.001)
    decided = wins + losses
    winrate = round((wins / decided) * 100, 2) if decided > 0 else None
    exp = round(net_r / sample_size, 4)

    gross_win = sum(r for r in valid_r if r > 0.001)
    gross_loss = sum(-r for r in valid_r if r < -0.001)
    if gross_loss > 0:
        pf = round(gross_win / gross_loss, 2)
    elif gross_win > 0:
        pf = None
    else:
        pf = 0.0 if sample_size > 0 else None

    return {
        "sample_size": sample_size,
        "net_r": net_r,
        "expectancy": exp,
        "winrate": winrate,
        "profit_factor": pf,
        "wins": wins,
        "losses": losses,
        "be": be,
    }


def calculate_window_comparisons(closed_sorted: List[Dict[str, Any]]) -> Dict[str, Any]:
    windows = [10, 20, 50]
    result = {}
    m = len(closed_sorted)

    for w in windows:
        if m < w:
            result[str(w)] = {
                "window_size": w,
                "eligible": False,
                "status": "insufficient_data",
                "status_message": f"Недостатньо угод ({m} із {w}) для вікна розміром {w}",
                "recent": calculate_window_block_metrics(closed_sorted),
                "prior": calculate_window_block_metrics([]),
                "delta_exp": None,
                "delta_winrate": None,
                "delta_profit_factor": None,
                "delta_net_r": None,
            }
        elif m < 2 * w:
            recent_recs = closed_sorted[-w:]
            prior_recs = closed_sorted[:-w]
            rec_m = calculate_window_block_metrics(recent_recs)
            pri_m = calculate_window_block_metrics(prior_recs)
            delta_exp = round(rec_m["expectancy"] - pri_m["expectancy"], 4) if (rec_m["expectancy"] is not None and pri_m["expectancy"] is not None) else None
            delta_wr = round(rec_m["winrate"] - pri_m["winrate"], 2) if (rec_m["winrate"] is not None and pri_m["winrate"] is not None) else None
            delta_pf = round(rec_m["profit_factor"] - pri_m["profit_factor"], 2) if (rec_m["profit_factor"] is not None and pri_m["profit_factor"] is not None) else None
            delta_net = round(rec_m["net_r"] - pri_m["net_r"], 2) if (rec_m["net_r"] is not None and pri_m["net_r"] is not None) else None

            result[str(w)] = {
                "window_size": w,
                "eligible": False,
                "status": "partial",
                "status_message": f"Доступний блок останніх {w} угод ({m} всього). Для повного порівняння потрібно щонайменше {2 * w} угод.",
                "recent": rec_m,
                "prior": pri_m,
                "delta_exp": delta_exp,
                "delta_winrate": delta_wr,
                "delta_profit_factor": delta_pf,
                "delta_net_r": delta_net,
            }
        else:
            recent_recs = closed_sorted[-w:]
            prior_recs = closed_sorted[-2 * w : -w]
            rec_m = calculate_window_block_metrics(recent_recs)
            pri_m = calculate_window_block_metrics(prior_recs)
            delta_exp = round(rec_m["expectancy"] - pri_m["expectancy"], 4) if (rec_m["expectancy"] is not None and pri_m["expectancy"] is not None) else None
            delta_wr = round(rec_m["winrate"] - pri_m["winrate"], 2) if (rec_m["winrate"] is not None and pri_m["winrate"] is not None) else None
            delta_pf = round(rec_m["profit_factor"] - pri_m["profit_factor"], 2) if (rec_m["profit_factor"] is not None and pri_m["profit_factor"] is not None) else None
            delta_net = round(rec_m["net_r"] - pri_m["net_r"], 2) if (rec_m["net_r"] is not None and pri_m["net_r"] is not None) else None

            result[str(w)] = {
                "window_size": w,
                "eligible": True,
                "status": "full",
                "status_message": f"Повноцінне порівняння блоків по {w} угод ({2 * w} із {m} угод)",
                "recent": rec_m,
                "prior": pri_m,
                "delta_exp": delta_exp,
                "delta_winrate": delta_wr,
                "delta_profit_factor": delta_pf,
                "delta_net_r": delta_net,
            }

    return result


MISTAKE_TAG_TRANSLATIONS = {
    "SL moved to BE": "Передчасне / планове переведення SL у BE",
    "Stop to BE": "Переведення Stop Loss у BE",
    "Early Exit": "Передчасне закриття позиції",
    "Trailing SL": "Супровід через Trailing SL",
    "Risk violation": "Порушення ризик-менеджменту",
    "Entry without confirmation": "Вхід без належного підтвердження",
    "Plan deviation": "Відхилення від торгового плану",
    "Emotional entry": "Емоційний / імпульсивний вхід",
    "entry_deviated": "Порушення плану на вході (Entry)",
    "mgmt_deviated": "Порушення плану при супроводі (Management)",
    "exit_deviated": "Порушення плану на виході (Exit)",
}


def calculate_mistake_evolution(closed_sorted: List[Dict[str, Any]], window_size: int = 20) -> List[Dict[str, Any]]:
    m = len(closed_sorted)
    if m < 2:
        return []

    # Check if there are any tags or deviations across all trades
    has_any_tag_or_dev = False
    for r in closed_sorted:
        if r.get("management_tags") or r.get("discipline_entry") == "deviated" or r.get("discipline_management") == "deviated" or r.get("discipline_exit") == "deviated":
            has_any_tag_or_dev = True
            break

    if not has_any_tag_or_dev:
        return []

    if m >= 2 * window_size:
        recent_slice = closed_sorted[-window_size:]
        prior_slice = closed_sorted[-2 * window_size : -window_size]
    else:
        mid = m // 2
        prior_slice = closed_sorted[:mid]
        recent_slice = closed_sorted[mid:]

    def _extract_tags(records: List[Dict[str, Any]]) -> Dict[str, int]:
        counts = {}
        for r in records:
            trade_tags = set(r.get("management_tags") or [])
            if r.get("discipline_entry") == "deviated":
                trade_tags.add("entry_deviated")
            if r.get("discipline_management") == "deviated":
                trade_tags.add("mgmt_deviated")
            if r.get("discipline_exit") == "deviated":
                trade_tags.add("exit_deviated")
            for t in trade_tags:
                counts[t] = counts.get(t, 0) + 1
        return counts

    recent_counts = _extract_tags(recent_slice)
    prior_counts = _extract_tags(prior_slice)
    all_observed_tags = set(recent_counts.keys()).union(set(prior_counts.keys()))

    if not all_observed_tags:
        return []

    items = []
    n_rec = len(recent_slice)
    n_pri = len(prior_slice)

    for tag in all_observed_tags:
        c_rec = recent_counts.get(tag, 0)
        c_pri = prior_counts.get(tag, 0)
        pct_rec = round((c_rec / n_rec) * 100, 1) if n_rec > 0 else 0.0
        pct_pri = round((c_pri / n_pri) * 100, 1) if n_pri > 0 else 0.0
        delta_pp = round(pct_rec - pct_pri, 1)

        trend = "unchanged"
        if delta_pp > 0:
            trend = "deteriorating"
        elif delta_pp < 0:
            trend = "improving"

        label = MISTAKE_TAG_TRANSLATIONS.get(tag, tag)

        items.append({
            "tag": tag,
            "label_uk": label,
            "total_count": c_rec + c_pri,
            "prior_count": c_pri,
            "recent_count": c_rec,
            "prior_pct": pct_pri,
            "recent_pct": pct_rec,
            "delta_pp": delta_pp,
            "sample_size": n_rec + n_pri,
            "trend": trend,
        })

    # Sort with greatest increase in frequency (deteriorating) first
    items.sort(key=lambda x: -x["delta_pp"])
    return items


def calculate_discipline_vs_performance(records: List[Dict[str, Any]]) -> Dict[str, Any]:
    valid_records = [r for r in records if r.get("realized_r") is not None]

    def _is_rated(r: Dict[str, Any]) -> bool:
        return (
            r.get("discipline_entry") in ("followed", "deviated")
            or r.get("discipline_management") in ("followed", "deviated")
            or r.get("discipline_exit") in ("followed", "deviated")
        )

    rated_records = [r for r in valid_records if _is_rated(r)]
    unrated_count = len(valid_records) - len(rated_records)
    total_rated = len(rated_records)

    def _build_group_perf(group_records: List[Dict[str, Any]], group_name: str, label_uk: str) -> Dict[str, Any]:
        count = len(group_records)
        if count == 0:
            return {
                "group_name": group_name,
                "label_uk": label_uk,
                "count": 0,
                "net_r": 0.0,
                "winrate": None,
                "expectancy": None,
                "avg_r": None,
                "wins": 0,
                "losses": 0,
                "be": 0,
            }
        vals = [r["realized_r"] for r in group_records]
        net_r = round(sum(vals), 2)
        wins = sum(1 for v in vals if v > 0.001)
        losses = sum(1 for v in vals if v < -0.001)
        be = sum(1 for v in vals if -0.001 <= v <= 0.001)
        decided = wins + losses
        winrate = round((wins / decided) * 100, 2) if decided > 0 else None
        exp = round(net_r / count, 4)
        avg_r = round(net_r / count, 2)
        return {
            "group_name": group_name,
            "label_uk": label_uk,
            "count": count,
            "net_r": net_r,
            "winrate": winrate,
            "expectancy": exp,
            "avg_r": avg_r,
            "wins": wins,
            "losses": losses,
            "be": be,
        }

    # Partition overall rated into Followed vs Deviated
    overall_followed = []
    overall_deviated = []
    for r in rated_records:
        if (
            r.get("discipline_entry") == "deviated"
            or r.get("discipline_management") == "deviated"
            or r.get("discipline_exit") == "deviated"
        ):
            overall_deviated.append(r)
        else:
            overall_followed.append(r)

    # Phase-level breakdowns
    phase_defs = [
        ("entry", "discipline_entry", "Вхід (Entry)"),
        ("management", "discipline_management", "Супровід (Management)"),
        ("exit", "discipline_exit", "Вихід (Exit)"),
    ]
    phases = []
    for phase_key, field_name, phase_label in phase_defs:
        p_fol = [r for r in valid_records if r.get(field_name) == "followed"]
        p_dev = [r for r in valid_records if r.get(field_name) == "deviated"]
        p_unrated = sum(1 for r in valid_records if r.get(field_name) not in ("followed", "deviated"))
        p_rated_total = len(p_fol) + len(p_dev)
        adh_pct = round((len(p_fol) / p_rated_total) * 100, 1) if p_rated_total > 0 else None

        phases.append({
            "phase_key": phase_key,
            "phase_label_uk": phase_label,
            "followed": _build_group_perf(p_fol, "followed", f"Дотримано ({phase_label})"),
            "deviated": _build_group_perf(p_dev, "deviated", f"Порушення ({phase_label})"),
            "unrated_count": p_unrated,
            "total_count": len(valid_records),
            "adherence_pct": adh_pct,
        })

    is_small = total_rated < 20
    caveat = "Спостережувана асоціація на поточній оціненій вибірці: результати угод із дотриманням плану порівнюються з угодами з відхиленнями. Це не є прямим доказом причинно-наслідкового зв'язку."
    if total_rated == 0:
        caveat = "Немає оцінених угод для розрахунку впливу дисципліни на результат. Оцініть фази виконання угод для активації аналітики."
    elif is_small:
        caveat += f" Попередження: вибірка оцінених угод мала ({total_rated} угод). Показники носять виключно оглядовий характер."

    return {
        "eligible": total_rated > 0,
        "total_rated_count": total_rated,
        "total_unrated_count": unrated_count,
        "is_small_sample": is_small,
        "caveat_text": caveat,
        "followed": _build_group_perf(overall_followed, "followed", "Виконано торговий план"),
        "deviated": _build_group_perf(overall_deviated, "deviated", "Зафіксовано порушення"),
        "phases": phases,
    }
