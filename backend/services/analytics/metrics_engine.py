from typing import List, Optional, Dict, Any, Tuple
import math
from backend.services.calculation_service import classify_financial_result

def calculate_core_financial_metrics(
    closed_records: List[Dict[str, Any]]
) -> Dict[str, Any]:
    """
    Computes deterministic financial metrics from closed trade records with known R.
    Each record in closed_records has at least:
      'realized_r': float (or None)
      'result': str ('Win', 'Lose', 'BE')
      'actual_risk_pct': float
    """
    valid_r_records = [r for r in closed_records if r.get("realized_r") is not None]
    
    if not valid_r_records:
        return {
            "net_r": None,
            "winrate": None,
            "be_rate": None,
            "expectancy": None,
            "profit_factor": None,
            "profit_factor_status": "no_data",
            "avg_win_r": None,
            "avg_loss_r": None,
            "avg_risk_pct": None,
            "best_execution_r": None,
            "worst_execution_r": None,
            "total_wins": 0,
            "total_losses": 0,
            "total_be": 0,
        }

    r_values = [r["realized_r"] for r in valid_r_records]
    net_r = round(sum(r_values), 4)
    
    wins = [r["realized_r"] for r in valid_r_records if classify_financial_result(r["realized_r"]) == "Win"]
    losses = [r["realized_r"] for r in valid_r_records if classify_financial_result(r["realized_r"]) == "Lose"]
    be_list = [r["realized_r"] for r in valid_r_records if classify_financial_result(r["realized_r"]) == "BE"]

    total_wins = len(wins)
    total_losses = len(losses)
    total_be = len(be_list)
    total_closed_with_r = len(valid_r_records)

    # Winrate: Wins / (Wins + Losses) * 100. BE excluded!
    decided_count = total_wins + total_losses
    winrate = round((total_wins / decided_count) * 100, 2) if decided_count > 0 else None

    # BE Rate: BE / Total Closed with R * 100
    be_rate = round((total_be / total_closed_with_r) * 100, 2) if total_closed_with_r > 0 else 0.0

    # Expectancy: Sum(R) / Total Closed with R (BE included at 0R)
    expectancy = round(net_r / total_closed_with_r, 4) if total_closed_with_r > 0 else None

    # Profit Factor
    gross_win = sum(w for w in r_values if w > 0)
    gross_loss = abs(sum(l for l in r_values if l < 0))

    if gross_loss > 0 and gross_win > 0:
        profit_factor = round(gross_win / gross_loss, 2)
        pf_status = "normal"
    elif gross_loss == 0 and gross_win > 0:
        profit_factor = None
        pf_status = "infinite_zero_losses"
    elif gross_loss > 0 and gross_win == 0:
        profit_factor = 0.0
        pf_status = "zero_wins"
    else:
        profit_factor = None
        pf_status = "no_data"

    # Avg Win / Avg Loss
    avg_win_r = round(sum(wins) / total_wins, 2) if total_wins > 0 else None
    avg_loss_r = round(sum(losses) / total_losses, 2) if total_losses > 0 else None

    # Avg Risk %
    risks = [r["actual_risk_pct"] for r in valid_r_records if r.get("actual_risk_pct") is not None and r["actual_risk_pct"] > 0]
    avg_risk_pct = round(sum(risks) / len(risks), 2) if risks else None

    # Best / Worst R
    best_r = round(max(r_values), 2) if r_values else None
    worst_r = round(min(r_values), 2) if r_values else None

    return {
        "net_r": round(net_r, 2),
        "winrate": winrate,
        "be_rate": be_rate,
        "expectancy": expectancy,
        "profit_factor": profit_factor,
        "profit_factor_status": pf_status,
        "avg_win_r": avg_win_r,
        "avg_loss_r": avg_loss_r,
        "avg_risk_pct": avg_risk_pct,
        "best_execution_r": best_r,
        "worst_execution_r": worst_r,
        "total_wins": total_wins,
        "total_losses": total_losses,
        "total_be": total_be,
    }


def calculate_edge_concentration(r_values: List[float]) -> Dict[str, Any]:
    """
    Edge Concentration = Sum(Top 5% Wins) / Gross Profit * 100%
    Eligible only when at least 5 winning executions exist.
    """
    wins = [r for r in r_values if r is not None and r > 0]
    gross_profit = sum(wins)

    if len(wins) < 5 or gross_profit <= 0:
        return {
            "eligible": False,
            "top_5_pct_wins_share": None,
            "top_trades_count": 0,
            "top_trades_sum_r": None,
            "gross_profit_r": round(gross_profit, 2) if gross_profit > 0 else None,
            "reason": "Потрібно щонайменше 5 прибуткових угод для оцінки концентрації",
            "interpretation": None
        }

    sorted_wins = sorted(wins, reverse=True)
    top_5_pct_count = max(1, int(math.ceil(len(sorted_wins) * 0.05)))
    top_wins_sum = sum(sorted_wins[:top_5_pct_count])

    share_pct = round((top_wins_sum / gross_profit) * 100, 1)
    interpretation = f"{share_pct}% валового прибутку згенеровано {top_5_pct_count} найкращими угодами"

    return {
        "eligible": True,
        "top_5_pct_wins_share": share_pct,
        "top_trades_count": top_5_pct_count,
        "top_trades_sum_r": round(top_wins_sum, 2),
        "gross_profit_r": round(gross_profit, 2),
        "reason": None,
        "interpretation": interpretation
    }
