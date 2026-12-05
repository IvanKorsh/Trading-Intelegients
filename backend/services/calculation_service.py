from datetime import date, datetime, time
from zoneinfo import ZoneInfo
from typing import Optional

FOREX_PAIRS = {
    "EURUSD", "GBPUSD", "USDJPY", "USDCHF", "USDCAD", "AUDUSD", "NZDUSD",
    "EURGBP", "EURJPY", "GBPJPY", "AUDJPY", "EURAUD", "EURCHF", "GBPCHF",
    "CADJPY", "NZDJPY", "AUDNZD", "AUDCAD", "GBPAUD", "GBPCAD", "EURNZD"
}

CRYPTO_PAIRS = {
    "BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT",
    "ADAUSDT", "AVAXUSDT", "DOTUSDT", "LINKUSDT", "NEARUSDT", "BTCUSD", "ETHUSD"
}

INDICES = {
    "NQ", "ES", "US30", "YM", "RTY", "DAX", "GER40", "NAS100", "US500", "SPX"
}

COMMODITIES = {
    "XAUUSD", "GOLD", "XAGUSD", "SILVER", "USOIL", "WTI", "BRENT", "UKOIL"
}

def categorize_instrument(instrument: str) -> str:
    cleaned = instrument.upper().replace("/", "").replace("-", "").strip()
    if cleaned in COMMODITIES or any(comm in cleaned for comm in ["XAU", "XAG", "OIL", "GOLD", "SILVER"]):
        return "Commodities"
    if cleaned in CRYPTO_PAIRS or "USDT" in cleaned or "BTC" in cleaned or "ETH" in cleaned or "SOL" in cleaned:
        return "Crypto"
    if cleaned in INDICES or any(ind in cleaned for ind in ["US30", "NAS", "SPX", "DAX", "NQ", "ES"]):
        return "Indices"
    if cleaned in FOREX_PAIRS or any(cleaned.endswith(curr) for curr in ["USD", "EUR", "JPY", "GBP", "CHF", "AUD", "CAD", "NZD"] if len(cleaned) == 6):
        return "Forex"
    return "Other"  # Do not classify unknown instruments as Forex

def resolve_planned_rr_and_target(actual_risk_pct: float, planned_rr: Optional[float], target_pct: Optional[float]) -> tuple[Optional[float], Optional[float]]:
    """
    Deterministically resolves planned_rr and target_pct with high precision (4 decimals, 2 for display).
    Planned RR is the primary user input.
    """
    if actual_risk_pct <= 0:
        return planned_rr, target_pct
        
    if planned_rr is not None:
        target = round(actual_risk_pct * planned_rr, 4)
        return round(planned_rr, 2), round(target, 2)
    elif target_pct is not None:
        rr = round(target_pct / actual_risk_pct, 2)
        return rr, round(target_pct, 2)
    return None, None

def resolve_realized_r_and_pnl(actual_risk_pct: float, realized_r: Optional[float], calculated_pnl_pct: Optional[float]) -> tuple[Optional[float], Optional[float]]:
    """
    Deterministically resolves realized_r and calculated_pnl_pct.
    If realized_r is provided, it is the canonical truth.
    If calculated_pnl_pct is provided (from PnL % input mode), derived R = pnl / risk.
    """
    if actual_risk_pct <= 0:
        return realized_r, calculated_pnl_pct

    if realized_r is not None:
        pnl = round(actual_risk_pct * realized_r, 4)
        return round(realized_r, 2), round(pnl, 2)
    elif calculated_pnl_pct is not None:
        r = round(calculated_pnl_pct / actual_risk_pct, 4)
        return round(r, 2), round(calculated_pnl_pct, 2)
    return None, None

def classify_financial_result(realized_r: Optional[float]) -> str:
    """
    Centralized canonical rule for classifying financial result:
    - realized_r is None -> 'Unspecified' (never 0R or BE!)
    - realized_r > 0.3 -> 'Win' (e.g. +1.0R, +0.31R)
    - realized_r < -0.3 -> 'Lose' (e.g. -1.0R, -0.31R)
    - -0.3 <= realized_r <= 0.3 -> 'BE' (strictly soft BE range, e.g. +0.2R, -0.1R, 0.0R)
    """
    if realized_r is None:
        return "Unspecified"
    if realized_r > 0.3:
        return "Win"
    elif realized_r < -0.3:
        return "Lose"
    else:
        return "BE"

def is_financial_result_inconsistent(realized_r: Optional[float], result: Optional[str]) -> bool:
    """
    Checks if a financial execution record has an inconsistency between numeric R and result status.
    - If realized_r is None: Open, Missed, or Unspecified results are not inconsistent. None is NOT zero!
    - If realized_r is a number: Canonical classification (Win, Lose, BE) must match result.
      e.g. 0.0R with Lose or Win is inconsistent. +1.0R with Lose is inconsistent. -1.0R with Win is inconsistent.
    """
    if realized_r is None:
        return False
    
    canonical = classify_financial_result(realized_r)
    if canonical == "Unspecified":
        return False
        
    # If a financial result was assigned (Win, Lose, BE) or even if non-financial like Open/Missed was paired with non-None R
    return result != canonical

def calculate_planned_rr(actual_risk_pct: float, target_pct: Optional[float]) -> Optional[float]:
    rr, _ = resolve_planned_rr_and_target(actual_risk_pct, None, target_pct)
    return rr

def calculate_pnl_pct(actual_risk_pct: float, realized_r: Optional[float]) -> Optional[float]:
    _, pnl = resolve_realized_r_and_pnl(actual_risk_pct, realized_r, None)
    return pnl

def calculate_duration_minutes(entry_time_str: Optional[str], exit_time_str: Optional[str]) -> Optional[int]:
    if not entry_time_str or not exit_time_str:
        return None
    try:
        t1 = datetime.strptime(entry_time_str[:5], "%H:%M")
        t2 = datetime.strptime(exit_time_str[:5], "%H:%M")
        diff = (t2 - t1).total_seconds() / 60
        if diff < 0:
            diff += 24 * 60  # crossed midnight
        return int(diff)
    except Exception:
        return None

def detect_trading_session(
    entry_date: date,
    entry_time_str: Optional[str],
    tz_name: str = "Europe/Kyiv",
    instrument_category: str = "Forex"
) -> Optional[str]:
    if not entry_time_str:
        return None
    
    try:
        # Parse time part
        parts = entry_time_str.split(":")
        hour = int(parts[0])
        minute = int(parts[1]) if len(parts) > 1 else 0
        second = int(parts[2]) if len(parts) > 2 else 0

        # Build timezone-aware local datetime
        local_tz = ZoneInfo(tz_name)
        local_dt = datetime(
            entry_date.year, entry_date.month, entry_date.day,
            hour, minute, second, tzinfo=local_tz
        )
        
        # Check weekend in local time
        is_weekend = local_dt.weekday() in (5, 6) # Saturday = 5, Sunday = 6
        if is_weekend:
            if instrument_category == "Crypto":
                return "Weekend / Crypto"
            return "Off-hours"

        # Convert to local market timezones for London and New York
        lon_dt = local_dt.astimezone(ZoneInfo("Europe/London"))
        lon_minutes = lon_dt.hour * 60 + lon_dt.minute

        ny_dt = local_dt.astimezone(ZoneInfo("America/New_York"))
        ny_minutes = ny_dt.hour * 60 + ny_dt.minute

        # New York AM: 08:00 - 12:00 local NY time (covers pre-market and cash open)
        if 8 * 60 <= ny_minutes < 12 * 60:
            return "New York AM"

        # New York PM: 12:00 - 17:00 local NY time
        if 12 * 60 <= ny_minutes < 17 * 60:
            return "New York PM"

        # London Session: 08:00 local London until NY active session begins
        if 8 * 60 <= lon_minutes < 16 * 60 + 30:
            return "London"

        # Asian Session (outside London and NY active hours)
        return "Asia"
    except Exception:
        return None
