from datetime import datetime, timezone, timedelta
from typing import List, Optional, Tuple, Dict, Any
from pydantic import BaseModel, Field

from backend.services.post_exit.provider import Candle, MarketDataResult


class PostExitAnalysisInput(BaseModel):
    execution_id: int
    symbol: str = "BTCUSDT"
    direction: str  # "Long" or "Short"
    entry_price: float
    initial_sl: float
    planned_tp: Optional[float] = None
    planned_rr: Optional[float] = None
    actual_exit_price: Optional[float] = None
    exit_datetime_utc: datetime
    exit_reason: Optional[str] = None  # "Break-even Stop", "Stop Loss", "Take Profit", "Manual Exit", "Other"


class PostExitAnalysisOutput(BaseModel):
    execution_id: int
    symbol: str
    direction: str
    status: str  # "ready", "pending", "insufficient_data", "market_data_unavailable", "incomplete_data", "needs_review"
    status_reason: Optional[str] = None
    
    # Prices
    entry_price: float
    initial_sl: float
    planned_tp: Optional[float] = None
    actual_exit_price: Optional[float] = None
    risk_distance: float = 0.0

    # Coverage Window (exact full M1 bars after exit minute)
    window_start_utc: datetime
    window_end_utc: datetime
    coverage_start_utc: Optional[datetime] = None
    coverage_end_utc: Optional[datetime] = None
    coverage_candles_count: int = 0
    r_at_4h_timestamp_utc: Optional[datetime] = None

    # 1. Entry-Anchored Metrics (Hypothetical Trajectory from Entry)
    best_r_from_entry: Optional[float] = None
    worst_r_from_entry: Optional[float] = None
    r_at_4h_from_entry: Optional[float] = None
    r_after_4h: Optional[float] = None  # Legacy alias for r_at_4h_from_entry

    # 2. Post-Exit Movement (Relative to Actual Exit Price, if provided)
    post_exit_mfe_r: Optional[float] = None
    post_exit_mae_r: Optional[float] = None
    post_exit_change_at_4h_r: Optional[float] = None

    # Events & Chronology
    tp_reached: bool = False
    sl_reached: bool = False
    return_to_entry: bool = False
    tp_reached_time_utc: Optional[datetime] = None
    sl_reached_time_utc: Optional[datetime] = None
    return_to_entry_time_utc: Optional[datetime] = None
    order_ambiguous: bool = False

    # Summaries
    summary_uk: Optional[str] = None
    summary_en: Optional[str] = None
    is_demo: bool = False


def validate_analysis_parameters(
    direction: str,
    entry_price: float,
    initial_sl: float,
    actual_exit_price: Optional[float] = None
) -> Tuple[bool, Optional[str], Optional[str]]:
    """
    Validates mathematical prerequisites for R-normalization:
    1. Positive real prices (> 0).
    2. Non-zero risk distance.
    3. Proper SL placement relative to Entry for Long and Short directions.
    """
    if entry_price <= 0 or initial_sl <= 0:
        return (
            False,
            "Ціни Entry та Initial SL мають бути додатними числами більше 0.",
            "Entry and Initial SL prices must be positive numbers greater than 0."
        )

    risk_distance = abs(entry_price - initial_sl)
    if risk_distance < 1e-6:
        return (
            False,
            "Ціна входу та Initial SL не можуть збігатися (нульова відстань ризику).",
            "Entry price and Initial SL cannot be identical (zero risk distance)."
        )

    is_long = direction.strip().lower() == "long"
    if is_long and initial_sl >= entry_price:
        return (
            False,
            f"Для Long-позиції Initial SL ({initial_sl}) повинен бути суворо нижче ціни входу ({entry_price}).",
            f"For Long position, Initial SL ({initial_sl}) must be strictly below Entry price ({entry_price})."
        )
    elif not is_long and initial_sl <= entry_price:
        return (
            False,
            f"Для Short-позиції Initial SL ({initial_sl}) повинен бути суворо вище ціни входу ({entry_price}).",
            f"For Short position, Initial SL ({initial_sl}) must be strictly above Entry price ({entry_price})."
        )

    if actual_exit_price is not None and actual_exit_price <= 0:
        return (
            False,
            "Фактична ціна виходу (Exit Price) має бути додатним числом більше 0.",
            "Actual Exit Price must be a positive number greater than 0."
        )

    return (True, None, None)


def normalize_r(price: float, entry_price: float, risk_distance: float, direction: str) -> float:
    """
    Entry-Anchored R formula:
    For Long:  (Price - Entry) / RiskDistance
    For Short: (Entry - Price) / RiskDistance
    """
    if risk_distance <= 0:
        return 0.0
    is_long = direction.strip().lower() == "long"
    if is_long:
        return (price - entry_price) / risk_distance
    else:
        return (entry_price - price) / risk_distance


def normalize_exit_movement_r(price: float, exit_price: float, risk_distance: float, direction: str) -> float:
    """
    Post-Exit Movement formula relative to Exit Price:
    For Long:  (Price - Exit) / RiskDistance
    For Short: (Exit - Price) / RiskDistance
    """
    if risk_distance <= 0:
        return 0.0
    is_long = direction.strip().lower() == "long"
    if is_long:
        return (price - exit_price) / risk_distance
    else:
        return (exit_price - price) / risk_distance


def analyze_post_exit(
    input_data: PostExitAnalysisInput,
    market_data: MarketDataResult
) -> PostExitAnalysisOutput:
    """
    Performs deterministic mathematical analysis of the 4-hour window following an Execution exit.
    
    Adheres strictly to:
    1. Validation of prices and risk distance.
    2. Exclusion of partial minute candle covering exit time (only fully covered post-exit candles).
    3. Explicit separation between Entry-Anchored Theoretical R and Post-Exit Movement from Exit Price.
    4. Strict complete data checks (240 M1 candles, gap detection).
    5. Objective non-judgmental factual summaries.
    """
    is_long = input_data.direction.strip().lower() == "long"
    entry_price = input_data.entry_price
    initial_sl = input_data.initial_sl
    actual_exit_price = input_data.actual_exit_price
    risk_distance = abs(entry_price - initial_sl)

    raw_exit_dt = input_data.exit_datetime_utc
    if raw_exit_dt.tzinfo is None:
        raw_exit_dt = raw_exit_dt.replace(tzinfo=timezone.utc)

    # 1. Parameter Validation
    is_valid, err_uk, err_en = validate_analysis_parameters(
        input_data.direction,
        entry_price,
        initial_sl,
        actual_exit_price
    )
    if not is_valid:
        return PostExitAnalysisOutput(
            execution_id=input_data.execution_id,
            symbol=input_data.symbol,
            direction=input_data.direction,
            status="insufficient_data",
            status_reason=err_uk,
            entry_price=entry_price,
            initial_sl=initial_sl,
            actual_exit_price=actual_exit_price,
            risk_distance=risk_distance,
            window_start_utc=raw_exit_dt,
            window_end_utc=raw_exit_dt + timedelta(hours=4)
        )

    # Calculate planned_tp if not given but planned_rr is provided
    planned_tp = input_data.planned_tp
    if planned_tp is None and input_data.planned_rr is not None and input_data.planned_rr > 0:
        if is_long:
            planned_tp = round(entry_price + (input_data.planned_rr * risk_distance), 4)
        else:
            planned_tp = round(entry_price - (input_data.planned_rr * risk_distance), 4)

    # 2. Post-Exit Window Definition & Partial Minute Exclusion
    # The exit occurred at raw_exit_dt (e.g. 15:42:35). The minute bar 15:42 contains movement before exit.
    # The first strictly fully-covered post-exit candle begins at the next full minute boundary.
    exit_minute_ts = int(raw_exit_dt.replace(second=0, microsecond=0).timestamp())
    eval_start_ts = exit_minute_ts + 60
    eval_end_ts = eval_start_ts + (240 * 60)  # 240 full minute candles

    coverage_start_utc = datetime.fromtimestamp(eval_start_ts, tz=timezone.utc)
    coverage_end_utc = datetime.fromtimestamp(eval_end_ts, tz=timezone.utc)

    now_utc = datetime.now(timezone.utc)
    if now_utc < coverage_end_utc:
        mins_remaining = max(1, int((coverage_end_utc - now_utc).total_seconds() / 60))
        return PostExitAnalysisOutput(
            execution_id=input_data.execution_id,
            symbol=input_data.symbol,
            direction=input_data.direction,
            status="pending",
            status_reason=f"Очікування завершення 4-годинного вікна спостереження (залишилося ~{mins_remaining} хв).",
            entry_price=entry_price,
            initial_sl=initial_sl,
            planned_tp=planned_tp,
            actual_exit_price=actual_exit_price,
            risk_distance=risk_distance,
            window_start_utc=raw_exit_dt,
            window_end_utc=coverage_end_utc,
            coverage_start_utc=coverage_start_utc,
            coverage_end_utc=coverage_end_utc
        )

    # 3. Filter fully covered candles strictly in [eval_start_ts, eval_end_ts)
    # Deduplicate and sort
    seen_times = set()
    cleaned_candles: List[Candle] = []
    for c in market_data.candles:
        if c.time not in seen_times:
            seen_times.add(c.time)
            cleaned_candles.append(c)
    cleaned_candles.sort(key=lambda x: x.time)

    eval_candles = [c for c in cleaned_candles if eval_start_ts <= c.time < eval_end_ts]

    # Verify candle OHLC validity
    for c in eval_candles:
        if not (c.high >= c.low and c.low <= c.open <= c.high and c.low <= c.close <= c.high and c.high > 0 and c.low > 0):
            return PostExitAnalysisOutput(
                execution_id=input_data.execution_id,
                symbol=input_data.symbol,
                direction=input_data.direction,
                status="incomplete_data",
                status_reason="Виявлено пошкоджені або некоректні OHLC-значення в котируваннях.",
                entry_price=entry_price,
                initial_sl=initial_sl,
                planned_tp=planned_tp,
                actual_exit_price=actual_exit_price,
                risk_distance=risk_distance,
                window_start_utc=raw_exit_dt,
                window_end_utc=coverage_end_utc,
                coverage_start_utc=coverage_start_utc,
                coverage_end_utc=coverage_end_utc,
                coverage_candles_count=len(eval_candles)
            )

    # Sequence and gap verification: require full 240 minutes for definitive conclusion
    gaps_detected = 0
    for i in range(1, len(eval_candles)):
        step = eval_candles[i].time - eval_candles[i - 1].time
        if step > 60:
            gaps_detected += (step // 60) - 1

    missing_candles_count = 240 - len(eval_candles)
    is_data_incomplete = missing_candles_count > 0 or gaps_detected > 0

    if is_data_incomplete:
        # We can calculate preliminary bounds if candles exist, but status must be incomplete_data
        status = "incomplete_data"
        status_reason = (
            f"Неповні дані ринку: отримано {len(eval_candles)} із 240 необхідних M1 свічок "
            f"(пропусків: {max(missing_candles_count, gaps_detected)}). "
            f"Категоричний висновок щодо черговості досягнення TP/SL неможливий."
        )
    else:
        status = "ready"
        status_reason = None

    if len(eval_candles) == 0:
        return PostExitAnalysisOutput(
            execution_id=input_data.execution_id,
            symbol=input_data.symbol,
            direction=input_data.direction,
            status="market_data_unavailable",
            status_reason="Відсутні котирування для вказаного 4-годинного інтервалу.",
            entry_price=entry_price,
            initial_sl=initial_sl,
            planned_tp=planned_tp,
            actual_exit_price=actual_exit_price,
            risk_distance=risk_distance,
            window_start_utc=raw_exit_dt,
            window_end_utc=coverage_end_utc,
            coverage_start_utc=coverage_start_utc,
            coverage_end_utc=coverage_end_utc,
            coverage_candles_count=0
        )

    # 4. Compute Metrics
    max_high = max(c.high for c in eval_candles)
    min_low = min(c.low for c in eval_candles)
    final_candle = eval_candles[-1]
    final_close = final_candle.close
    r_at_4h_timestamp_utc = final_candle.datetime_utc

    # 4.1. Entry-Anchored R (Theoretical Trajectory from Entry)
    if is_long:
        best_r_from_entry = round((max_high - entry_price) / risk_distance, 2)
        worst_r_from_entry = round((min_low - entry_price) / risk_distance, 2)
        r_at_4h_from_entry = round((final_close - entry_price) / risk_distance, 2)
    else:
        best_r_from_entry = round((entry_price - min_low) / risk_distance, 2)
        worst_r_from_entry = round((entry_price - max_high) / risk_distance, 2)
        r_at_4h_from_entry = round((entry_price - final_close) / risk_distance, 2)

    # 4.2. Post-Exit Movement (Relative to Actual Exit Price, if provided)
    post_exit_mfe_r = None
    post_exit_mae_r = None
    post_exit_change_at_4h_r = None

    if actual_exit_price is not None:
        if is_long:
            post_exit_mfe_r = round((max_high - actual_exit_price) / risk_distance, 2)
            post_exit_mae_r = round((actual_exit_price - min_low) / risk_distance, 2)
            post_exit_change_at_4h_r = round((final_close - actual_exit_price) / risk_distance, 2)
        else:
            post_exit_mfe_r = round((actual_exit_price - min_low) / risk_distance, 2)
            post_exit_mae_r = round((max_high - actual_exit_price) / risk_distance, 2)
            post_exit_change_at_4h_r = round((actual_exit_price - final_close) / risk_distance, 2)

    # 5. Detect Level Touches & Ambiguity (Single-Candle Check)
    tp_reached = False
    sl_reached = False
    return_to_entry = False
    tp_time: Optional[datetime] = None
    sl_time: Optional[datetime] = None
    entry_time_ret: Optional[datetime] = None
    order_ambiguous = False
    ambiguous_time: Optional[datetime] = None

    for c in eval_candles:
        c_dt = c.datetime_utc
        candle_touches_tp = False
        candle_touches_sl = False

        # TP Check
        if planned_tp is not None:
            if is_long and c.high >= planned_tp:
                candle_touches_tp = True
            elif not is_long and c.low <= planned_tp:
                candle_touches_tp = True

        # SL Check
        if is_long and c.low <= initial_sl:
            candle_touches_sl = True
        elif not is_long and c.high >= initial_sl:
            candle_touches_sl = True

        # Ambiguity check: both levels reached in the same 1-minute candle
        if candle_touches_tp and candle_touches_sl and planned_tp is not None:
            # If neither has occurred prior to this candle, order of first touch is ambiguous
            if not tp_reached and not sl_reached:
                order_ambiguous = True
                ambiguous_time = c_dt

        if candle_touches_tp and not tp_reached:
            tp_reached = True
            tp_time = c_dt

        if candle_touches_sl and not sl_reached:
            sl_reached = True
            sl_time = c_dt

        # Return to Entry Check
        if not return_to_entry:
            if is_long:
                if c.high >= entry_price and c.low <= entry_price:
                    return_to_entry = True
                    entry_time_ret = c_dt
                elif actual_exit_price is not None and actual_exit_price < entry_price and c.high >= entry_price:
                    return_to_entry = True
                    entry_time_ret = c_dt
            else:
                if c.low <= entry_price and c.high >= entry_price:
                    return_to_entry = True
                    entry_time_ret = c_dt
                elif actual_exit_price is not None and actual_exit_price > entry_price and c.low <= entry_price:
                    return_to_entry = True
                    entry_time_ret = c_dt

    # If data is incomplete, we cannot make definitive assertions on touch order
    if is_data_incomplete:
        order_ambiguous = True
    elif order_ambiguous:
        status = "needs_review"
        status_reason = (
            f"Порядок досягнення рівнів неоднозначний: початковий SL та planned TP були "
            f"перетнуті в межах однієї 1m-свічки ({ambiguous_time.strftime('%H:%M') if ambiguous_time else ''}). "
            f"Неможливо достовірно визначити черговість за хвилинним графіком."
        )

    # 6. Objective Non-Judgmental Summaries
    reason_norm = (input_data.exit_reason or "").lower()
    summary_uk = ""
    summary_en = ""

    if order_ambiguous:
        summary_uk = (
            f"Порядок досягнення рівнів неоднозначний: початковий SL та planned TP були перетнуті "
            f"в межах однієї 1m-свічки. Неможливо достовірно визначити, яка подія відбулася першою. "
            f"Найкращий рівень від входу: +{best_r_from_entry}R, найгірший: {worst_r_from_entry}R. "
            f"Теоретичний R через 4h від входу: {r_at_4h_from_entry}R."
        )
        summary_en = (
            f"Order of events is ambiguous: both initial SL and planned TP were touched within the same 1m candle. "
            f"Best level from entry: +{best_r_from_entry}R, worst: {worst_r_from_entry}R. "
            f"Theoretical R at 4h: {r_at_4h_from_entry}R."
        )
    elif "break-even" in reason_norm or "be" in reason_norm:
        if tp_reached and (not sl_reached or (tp_time and sl_time and tp_time < sl_time)):
            tp_mins = int((tp_time - coverage_start_utc).total_seconds() / 60) if tp_time else 0
            summary_uk = (
                f"Протягом 4 годин після закриття в BE ціна досягла початкового TP через {tp_mins} хв. "
                f"Найкращий рівень від початкового Entry становив +{best_r_from_entry}R "
                f"(теоретичний результат через 4 години: {r_at_4h_from_entry}R). "
                f"Це привід перевірити правила переведення позиції в BE, але не свідчить про відхилення від плану."
            )
            summary_en = (
                f"Within 4 hours after exiting at BE, price reached the initial TP after {tp_mins}m. "
                f"Best level from initial Entry was +{best_r_from_entry}R (theoretical R at 4h: {r_at_4h_from_entry}R). "
                f"This suggests reviewing BE adjustment rules, but is not evidence of a discipline breach."
            )
        elif sl_reached and (not tp_reached or (sl_time and tp_time and sl_time < tp_time)):
            sl_mins = int((sl_time - coverage_start_utc).total_seconds() / 60) if sl_time else 0
            summary_uk = (
                f"Після закриття в BE ціна торкнулася початкового SL через {sl_mins} хв. "
                f"За спостережуваними котируваннями вихід захистив позицію від подальшого руху проти неї "
                f"до рівня початкового стопа (найгірший рівень від входу: {worst_r_from_entry}R)."
            )
            summary_en = (
                f"After exiting at BE, price touched the initial SL after {sl_mins}m. "
                f"Based on observed quotes, the exit protected the position from further adverse movement "
                f"toward the initial stop level (worst level from entry: {worst_r_from_entry}R)."
            )
        else:
            summary_uk = (
                f"Після закриття в BE ціна коливалася в діапазоні між SL та TP. "
                f"Найкращий рівень від початкового входу: +{best_r_from_entry}R, найгірший: {worst_r_from_entry}R. "
                f"Теоретичний R через 4 години: {r_at_4h_from_entry}R від входу."
            )
            summary_en = (
                f"After exiting at BE, price fluctuated within the SL-TP range. "
                f"Best level from initial entry: +{best_r_from_entry}R, worst: {worst_r_from_entry}R. "
                f"Theoretical R at 4h: {r_at_4h_from_entry}R."
            )
    elif "stop loss" in reason_norm or "sl" in reason_norm:
        if return_to_entry:
            ret_mins = int((entry_time_ret - coverage_start_utc).total_seconds() / 60) if entry_time_ret else 0
            summary_uk = (
                f"Після закриття по SL ціна повернулася до початкового Entry через {ret_mins} хв. "
                f"Це спостереження про подальшу ринкову поведінку, а не підтвердження помилки у встановленні стопа. "
                f"(Найкращий рівень від входу: +{best_r_from_entry}R, теоретичний R через 4 години: {r_at_4h_from_entry}R)."
            )
            summary_en = (
                f"After exiting at SL, price returned to the initial Entry level after {ret_mins}m. "
                f"This is an observation of subsequent market behavior, not proof that the stop placement was incorrect. "
                f"(Best level from entry: +{best_r_from_entry}R, theoretical R at 4h: {r_at_4h_from_entry}R)."
            )
        else:
            summary_uk = (
                f"Після закриття по SL ціна продовжила рух проти позиції (найгірший рівень від входу: {worst_r_from_entry}R). "
                f"Захисний стоп обмежив подальше відхилення. Теоретичний R через 4 години: {r_at_4h_from_entry}R."
            )
            summary_en = (
                f"After exiting at SL, price continued to move against the trade (worst level from entry: {worst_r_from_entry}R). "
                f"The stop loss contained further deviation. Theoretical R at 4h: {r_at_4h_from_entry}R."
            )
    else:
        exit_lbl = input_data.exit_reason or "Manual Exit"
        summary_uk = (
            f"Після закриття ({exit_lbl}) найкращий рівень від початкового входу становив +{best_r_from_entry}R, "
            f"найгірший: {worst_r_from_entry}R. Теоретичний результат через 4 години: {r_at_4h_from_entry}R від входу."
        )
        summary_en = (
            f"After exit ({exit_lbl}), best level from initial entry was +{best_r_from_entry}R, "
            f"worst: {worst_r_from_entry}R. Theoretical result at 4h mark: {r_at_4h_from_entry}R from entry."
        )

    # Append post-exit exit-price movement note if actual_exit_price was provided
    if actual_exit_price is not None and post_exit_mfe_r is not None:
        movement_note_uk = (
            f" Рух від фактичної ціни закриття ({actual_exit_price}): "
            f"сприятливий (MFE) +{post_exit_mfe_r}R, несприятливий (MAE) {post_exit_mae_r}R."
        )
        movement_note_en = (
            f" Movement from actual exit price ({actual_exit_price}): "
            f"favorable (MFE) +{post_exit_mfe_r}R, adverse (MAE) {post_exit_mae_r}R."
        )
        summary_uk += movement_note_uk
        summary_en += movement_note_en

    return PostExitAnalysisOutput(
        execution_id=input_data.execution_id,
        symbol=input_data.symbol,
        direction=input_data.direction,
        status=status,
        status_reason=status_reason,
        entry_price=entry_price,
        initial_sl=initial_sl,
        planned_tp=planned_tp,
        actual_exit_price=actual_exit_price,
        risk_distance=risk_distance,
        window_start_utc=raw_exit_dt,
        window_end_utc=coverage_end_utc,
        coverage_start_utc=coverage_start_utc,
        coverage_end_utc=coverage_end_utc,
        coverage_candles_count=len(eval_candles),
        r_at_4h_timestamp_utc=r_at_4h_timestamp_utc,
        best_r_from_entry=best_r_from_entry,
        worst_r_from_entry=worst_r_from_entry,
        r_at_4h_from_entry=r_at_4h_from_entry,
        r_after_4h=r_at_4h_from_entry,
        post_exit_mfe_r=post_exit_mfe_r,
        post_exit_mae_r=post_exit_mae_r,
        post_exit_change_at_4h_r=post_exit_change_at_4h_r,
        tp_reached=tp_reached,
        sl_reached=sl_reached,
        return_to_entry=return_to_entry,
        tp_reached_time_utc=tp_time,
        sl_reached_time_utc=sl_time,
        return_to_entry_time_utc=entry_time_ret,
        order_ambiguous=order_ambiguous,
        summary_uk=summary_uk,
        summary_en=summary_en,
        is_demo=False
    )
