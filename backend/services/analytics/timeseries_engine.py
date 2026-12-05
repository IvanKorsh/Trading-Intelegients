from typing import List, Dict, Any, Optional, Tuple
from collections import defaultdict

def sort_chronological_records(records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Applies the deterministic chronological sorting rule:
    ORDER BY effective_date ASC, COALESCE(exit_time, entry_time, '23:59:59') ASC, id ASC
    Records without effective_date are excluded from chronological curves.
    """
    valid = [r for r in records if r.get("effective_date")]
    
    def sort_key(item):
        d = str(item["effective_date"])
        t = item.get("exit_time") or item.get("entry_time") or "23:59:59"
        idx = item.get("id") or 0
        return (d, t, idx)

    return sorted(valid, key=sort_key)


def calculate_timeseries_metrics(
    chronological_records: List[Dict[str, Any]]
) -> Dict[str, Any]:
    """
    Calculates:
    - Equity curve (cumulative R, running drawdown)
    - Max drawdown depth, peak and trough details
    - Recovery factor = Net R / Max Drawdown R
    - Rolling expectancy (window of 20)
    - Consecutive win & loss streaks (BE resets streak)
    - R distribution bins
    """
    if not chronological_records:
        return {
            "equity_curve": [],
            "max_drawdown": None,
            "max_drawdown_r": None,
            "max_drawdown_formatted": None,
            "recovery_factor": None,
            "rolling_expectancy_20": None,
            "rolling_expectancy_series": [],
            "rolling_expectancy_series_10": [],
            "rolling_expectancy_series_50": [],
            "rolling_trend": "insufficient_data",
            "win_streak": 0,
            "loss_streak": 0,
            "r_distribution": {
                "bins": ["< -1R", "[-1R, 0R)", "0R (BE)", "(0R, +2R)", "[+2R, +3R]", "> +3R"],
                "counts": [0, 0, 0, 0, 0, 0]
            }
        }

    equity_curve = []
    cum_r = 0.0
    peak = 0.0
    max_dd_depth = 0.0
    
    # Peak and trough tracking for Max Drawdown
    current_peak_val = 0.0
    current_peak_date = None
    
    max_dd_peak_val = 0.0
    max_dd_peak_date = None
    max_dd_trough_val = 0.0
    max_dd_trough_date = None

    # Streak tracking
    current_win_streak = 0
    current_loss_streak = 0
    max_win_streak = 0
    max_loss_streak = 0

    # R distribution bins
    # ["< -1R", "-1R", "0R (BE)", "+1R to +2R", "+2R to +3R", "> +3R"]
    counts = [0, 0, 0, 0, 0, 0]

    all_r_sequence = []

    for idx, r_item in enumerate(chronological_records, start=1):
        r_val = float(r_item.get("realized_r", 0.0))
        cum_r = round(cum_r + r_val, 4)
        all_r_sequence.append(r_val)

        date_str = str(r_item.get("effective_date") or r_item.get("exit_date") or "")
        time_str = r_item.get("exit_time") if r_item.get("effective_date_source") == "exit_date" else None
        date_source = r_item.get("effective_date_source", "exit_date")

        if cum_r > current_peak_val:
            current_peak_val = cum_r
            current_peak_date = date_str

        dd_r = round(cum_r - current_peak_val, 4)  # <= 0
        depth = abs(dd_r)

        if depth > max_dd_depth:
            max_dd_depth = depth
            max_dd_peak_val = current_peak_val
            max_dd_peak_date = current_peak_date
            max_dd_trough_val = cum_r
            max_dd_trough_date = date_str

        equity_curve.append({
            "index": idx,
            "date": date_str,
            "time": time_str,
            "date_source": date_source,
            "realized_r": round(r_val, 2),
            "cum_r": round(cum_r, 2),
            "drawdown_r": dd_r,
            "idea_id": r_item.get("idea_id", 0),
            "execution_id": r_item.get("id", 0),
        })

        # Streaks: BE (0R) resets both streaks
        res = r_item.get("result")
        if res == "Win" or (res not in ("Lose", "BE") and r_val > 0):
            current_win_streak += 1
            current_loss_streak = 0
            if current_win_streak > max_win_streak:
                max_win_streak = current_win_streak
        elif res == "Lose" or (res not in ("Win", "BE") and r_val < 0):
            current_loss_streak += 1
            current_win_streak = 0
            if current_loss_streak > max_loss_streak:
                max_loss_streak = current_loss_streak
        else:
            # BE or neutral resets streak
            current_win_streak = 0
            current_loss_streak = 0

        # Binning: Full partition of real numbers (-inf to +inf) without gaps or overlaps
        # 0: "< -1R"      -> (-inf, -1.0)
        # 1: "-1R"        -> [-1.0, -0.001)  (Standard 1R loss down to small losses)
        # 2: "0R (BE)"    -> [-0.001, +0.001] (Breakeven zone)
        # 3: "+1R to +2R" -> (+0.001, 2.0)   (Gains up to 2R)
        # 4: "+2R to +3R" -> [2.0, 3.0]      (2R to 3R inclusive)
        # 5: "> +3R"      -> (3.0, +inf)     (Runs above 3R)
        if r_val < -1.0:
            counts[0] += 1
        elif -1.0 <= r_val < -0.001:
            counts[1] += 1
        elif -0.001 <= r_val <= 0.001:
            counts[2] += 1
        elif 0.001 < r_val < 2.0:
            counts[3] += 1
        elif 2.0 <= r_val <= 3.0:
            counts[4] += 1
        else:  # r_val > 3.0
            counts[5] += 1

    # Recovery Factor: Net R / Max Drawdown R
    net_r = cum_r
    if net_r > 0 and max_dd_depth > 0:
        recovery_factor = round(net_r / max_dd_depth, 2)
    else:
        recovery_factor = None

    # Rolling Expectancy series for windows 10, 20, 50 with O(N) sliding window
    def _compute_rolling_exp(all_r: List[float], w_size: int) -> List[Dict[str, Any]]:
        res_series = []
        w_sum = 0.0
        for i, r_val in enumerate(all_r):
            w_sum += r_val
            if i >= w_size:
                w_sum -= all_r[i - w_size]
            if i >= w_size - 1:
                res_series.append({
                    "index": i + 1,
                    "rolling_exp": round(w_sum / w_size, 4)
                })
        return res_series

    rolling_series_10 = _compute_rolling_exp(all_r_sequence, 10)
    rolling_series = _compute_rolling_exp(all_r_sequence, 20)
    rolling_series_50 = _compute_rolling_exp(all_r_sequence, 50)

    latest_rolling_exp = rolling_series[-1]["rolling_exp"] if rolling_series else None
    
    # Trend evaluation
    trend = "insufficient_data"
    if len(rolling_series) >= 5:
        first_recent = rolling_series[-5]["rolling_exp"]
        last_recent = rolling_series[-1]["rolling_exp"]
        if last_recent > first_recent + 0.05:
            trend = "improving"
        elif last_recent < first_recent - 0.05:
            trend = "deteriorating"
        else:
            trend = "neutral"

    # Daily End-Of-Day Drawdown calculation for historical accuracy when intraday sequence is unverified
    daily_aggregates = defaultdict(float)
    for r_item in chronological_records:
        d = str(r_item.get("effective_date") or r_item.get("exit_date") or "")
        daily_aggregates[d] += float(r_item.get("realized_r", 0.0))

    eod_cum = 0.0
    eod_peak = 0.0
    eod_max_dd = 0.0
    for d_key in sorted(daily_aggregates.keys()):
        eod_cum = round(eod_cum + daily_aggregates[d_key], 4)
        if eod_cum > eod_peak:
            eod_peak = eod_cum
        eod_depth = abs(round(eod_cum - eod_peak, 4))
        if eod_depth > eod_max_dd:
            eod_max_dd = eod_depth

    max_dd_info = None
    if max_dd_depth > 0:
        max_dd_info = {
            "depth_r": round(max_dd_depth, 2),
            "peak_cum_r": round(max_dd_peak_val, 2),
            "trough_cum_r": round(max_dd_trough_val, 2),
            "peak_date": max_dd_peak_date,
            "trough_date": max_dd_trough_date,
            "calculation_basis": "trade_sequence",
            "eod_depth_r": round(eod_max_dd, 2),
        }

    return {
        "equity_curve": equity_curve,
        "max_drawdown": max_dd_info,
        "max_drawdown_r": round(max_dd_depth, 2) if max_dd_depth > 0 else 0.0,
        "max_drawdown_formatted": f"-{round(max_dd_depth, 2)}R" if max_dd_depth > 0 else "0.0R",
        "recovery_factor": recovery_factor,
        "rolling_expectancy_20": latest_rolling_exp,
        "rolling_expectancy_series": rolling_series,
        "rolling_expectancy_series_10": rolling_series_10,
        "rolling_expectancy_series_50": rolling_series_50,
        "rolling_trend": trend,
        "win_streak": max_win_streak,
        "loss_streak": max_loss_streak,
        "r_distribution": {
            "bins": ["< -1R", "[-1R, 0R)", "0R (BE)", "(0R, +2R)", "[+2R, +3R]", "> +3R"],
            "counts": counts
        }
    }
