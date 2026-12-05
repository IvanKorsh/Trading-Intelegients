from typing import List, Dict, Any, Optional
from backend.services.calculation_service import classify_financial_result

def calculate_calendar_daily_and_monthly(
    records: List[Dict[str, Any]],
    year: int,
    month: int
) -> Dict[str, Any]:
    """
    Groups closed executions by exit_date strictly for the requested year and month.
    Days without any closed trades have state 'no_trades' and are never marked as BE.
    """
    month_prefix = f"{year:04d}-{month:02d}"

    days_data: Dict[str, Dict[str, Any]] = {}
    month_records = []

    for r in records:
        eff_date = r.get("effective_date") or r.get("exit_date")
        if not eff_date:
            continue
        date_str = str(eff_date)
        if not date_str.startswith(month_prefix):
            continue

        month_records.append(r)
        if date_str not in days_data:
            days_data[date_str] = {
                "net_r": 0.0,
                "trades_count": 0,
                "wins": 0,
                "losses": 0,
                "be": 0,
                "fallback_trades_count": 0,
                "idea_ids": set(),
                "r_list": []
            }

        day_slot = days_data[date_str]
        day_slot["trades_count"] += 1
        if r.get("effective_date_source") == "historical_trade_date":
            day_slot["fallback_trades_count"] += 1
        r_val = r.get("realized_r")
        if r_val is not None:
            day_slot["net_r"] += r_val
            day_slot["r_list"].append(r_val)

        res = r.get("result")
        if r_val is not None:
            classified = classify_financial_result(r_val)
            if classified == "Win":
                day_slot["wins"] += 1
            elif classified == "Lose":
                day_slot["losses"] += 1
            elif classified == "BE":
                day_slot["be"] += 1
        else:
            if res == "Win":
                day_slot["wins"] += 1
            elif res == "Lose":
                day_slot["losses"] += 1
            elif res == "BE":
                day_slot["be"] += 1

        if r.get("idea_id"):
            day_slot["idea_ids"].add(r["idea_id"])

    # Format days output
    formatted_days = {}
    for d_str, val in sorted(days_data.items()):
        net_r_val = round(val["net_r"], 2)
        if net_r_val > 0:
            status = "win"
        elif net_r_val < 0:
            status = "loss"
        elif val["trades_count"] > 0:
            status = "be"
        else:
            status = "no_trades"

        formatted_days[d_str] = {
            "net_r": net_r_val,
            "trades_count": val["trades_count"],
            "wins": val["wins"],
            "losses": val["losses"],
            "be": val["be"],
            "status": status,
            "idea_ids": sorted(list(val["idea_ids"])),
            "has_fallback_dates": val["fallback_trades_count"] > 0,
            "fallback_trades_count": val["fallback_trades_count"],
        }

    # Monthly Summary
    m_r_list = [r["realized_r"] for r in month_records if r.get("realized_r") is not None]
    m_net_r = round(sum(m_r_list), 2)
    m_closed = len(month_records)
    m_be = sum(1 for r in month_records if (classify_financial_result(r.get("realized_r")) == "BE" if r.get("realized_r") is not None else r.get("result") == "BE"))
    m_wins = sum(1 for r in month_records if (classify_financial_result(r.get("realized_r")) == "Win" if r.get("realized_r") is not None else r.get("result") == "Win"))
    m_losses = sum(1 for r in month_records if (classify_financial_result(r.get("realized_r")) == "Lose" if r.get("realized_r") is not None else r.get("result") == "Lose"))

    m_exp = round(m_net_r / len(m_r_list), 4) if m_r_list else None
    decided = m_wins + m_losses
    m_winrate = round((m_wins / decided) * 100, 2) if decided > 0 else None

    return {
        "year": year,
        "month": month,
        "days": formatted_days,
        "monthly_summary": {
            "net_r": m_net_r,
            "expectancy": m_exp,
            "winrate": m_winrate,
            "total_closed": m_closed,
            "be_count": m_be
        }
    }
