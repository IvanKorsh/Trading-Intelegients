from datetime import date
from backend.services.calculation_service import (
    calculate_planned_rr,
    calculate_pnl_pct,
    calculate_duration_minutes,
    detect_trading_session,
    categorize_instrument,
    classify_financial_result
)

def test_instrument_categorization():
    assert categorize_instrument("EURUSD") == "Forex"
    assert categorize_instrument("GBP/JPY") == "Forex"
    assert categorize_instrument("BTCUSDT") == "Crypto"
    assert categorize_instrument("SOL-USDT") == "Crypto"
    assert categorize_instrument("NQ") == "Indices"
    assert categorize_instrument("US30") == "Indices"
    assert categorize_instrument("XAUUSD") == "Commodities"

def test_financial_calculations():
    # Planned RR
    assert calculate_planned_rr(0.5, 1.5) == 3.0
    assert calculate_planned_rr(1.0, 2.5) == 2.5
    assert calculate_planned_rr(0.0, 2.5) is None
    assert calculate_planned_rr(1.0, None) is None

    # Calculated PnL %
    assert calculate_pnl_pct(0.5, 3.0) == 1.5
    assert calculate_pnl_pct(1.0, -1.0) == -1.0
    assert calculate_pnl_pct(0.5, 0.0) == 0.0
    assert calculate_pnl_pct(0.5, None) is None

    # Duration
    assert calculate_duration_minutes("10:00", "11:30") == 90
    assert calculate_duration_minutes("23:30", "01:00") == 90
    assert calculate_duration_minutes(None, "11:00") is None

import pytest

@pytest.mark.parametrize("trade_date,time_str,expected_session", [
    # 1. Normal Winter (Jan 14, 2026) - No DST in US or Europe
    (date(2026, 1, 14), "10:30", "London"),         # 08:30 London
    (date(2026, 1, 14), "16:30", "New York AM"),    # 09:30 NY cash open
    (date(2026, 1, 14), "20:00", "New York PM"),    # 13:00 NY
    (date(2026, 1, 14), "04:00", "Asia"),           # Tokyo active

    # 2. Spring DST Gap (March 18, 2026) - US switched to EDT (UTC-4), Europe still GMT/EET (UTC+2)
    # NY cash open happens 1 hour earlier relative to Kyiv (15:30 Kyiv instead of 16:30)
    (date(2026, 3, 18), "10:30", "London"),         # 08:30 London GMT
    (date(2026, 3, 18), "15:30", "New York AM"),    # 09:30 NY cash open (EDT)
    (date(2026, 3, 18), "19:00", "New York PM"),    # 13:00 NY

    # 3. Summer (July 15, 2026) - Both Europe and US on DST (BST UTC+1, EDT UTC-4, Kyiv UTC+3)
    (date(2026, 7, 15), "10:30", "London"),         # 08:30 London BST
    (date(2026, 7, 15), "16:30", "New York AM"),    # 09:30 NY cash open
    (date(2026, 7, 15), "20:00", "New York PM"),    # 13:00 NY

    # 4. Autumn DST Gap (Nov 3, 2026) - Europe back to winter time, US still on DST
    (date(2026, 11, 3), "10:30", "London"),         # 08:30 London GMT
    (date(2026, 11, 3), "15:30", "New York AM"),    # 09:30 NY cash open
])
def test_trading_session_dst_transitions(trade_date, time_str, expected_session):
    assert detect_trading_session(trade_date, time_str, "Europe/Kyiv") == expected_session

def test_trading_session_detection_kyiv_time():
    trade_date = date(2026, 10, 14)
    assert detect_trading_session(trade_date, "05:00", "Europe/Kyiv") == "Asia"
    assert detect_trading_session(trade_date, "10:30", "Europe/Kyiv") == "London"
    assert detect_trading_session(trade_date, "16:30", "Europe/Kyiv") == "New York AM"
    assert detect_trading_session(trade_date, "20:00", "Europe/Kyiv") == "New York PM"
    assert detect_trading_session(trade_date, None, "Europe/Kyiv") is None

def test_trading_session_weekend():
    # Saturday, Oct 17, 2026
    saturday = date(2026, 10, 17)

    # Crypto on weekend
    assert detect_trading_session(saturday, "14:00", "Europe/Kyiv", "Crypto") == "Weekend / Crypto"

    # Forex on weekend -> Off-hours
    assert detect_trading_session(saturday, "14:00", "Europe/Kyiv", "Forex") == "Off-hours"

def test_classify_financial_result():
    # Soft BE test cases ([-0.3, 0.3] -> BE):
    # -1R -> Lose
    assert classify_financial_result(-1.0) == "Lose"
    # -0.31R -> Lose
    assert classify_financial_result(-0.31) == "Lose"
    # -0.3R -> BE (lower boundary)
    assert classify_financial_result(-0.3) == "BE"
    # -0.1R -> BE (micro-loss is BE)
    assert classify_financial_result(-0.1) == "BE"
    # -0.04R -> BE
    assert classify_financial_result(-0.04) == "BE"
    # 0R -> BE
    assert classify_financial_result(0.0) == "BE"
    # +0.04R -> BE
    assert classify_financial_result(0.04) == "BE"
    # +0.2R -> BE (micro-win is BE)
    assert classify_financial_result(0.2) == "BE"
    # +0.3R -> BE (upper boundary)
    assert classify_financial_result(0.3) == "BE"
    # +0.31R -> Win
    assert classify_financial_result(0.31) == "Win"
    # +1R -> Win
    assert classify_financial_result(1.0) == "Win"

    # None (NULL) is NEVER 0R or BE!
    assert classify_financial_result(None) == "Unspecified"
