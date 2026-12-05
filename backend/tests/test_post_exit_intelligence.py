import pytest
from datetime import datetime, timezone, timedelta, date
from typing import List, Optional, Dict, Any
from zoneinfo import ZoneInfo
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.database import Base
from backend.services.post_exit.provider import Candle, MarketDataResult
from backend.services.post_exit.analyzer import (
    PostExitAnalysisInput,
    PostExitAnalysisOutput,
    analyze_post_exit,
    normalize_r,
    normalize_exit_movement_r,
    validate_analysis_parameters,
)
from backend.models.account import Account
from backend.models.trade import TradingIdea, Execution
from backend.services.post_exit_service import (
    parse_execution_exit_datetime,
    run_post_exit_for_execution,
    get_post_exit_candidates,
)
from backend.routes.post_exit import get_demo_preview


def make_mock_candles(
    base_time: datetime,
    count: int,
    open_p: float,
    high_p: float,
    low_p: float,
    close_p: float,
    minute_offset: int = 1
) -> List[Candle]:
    candles = []
    for i in range(count):
        ts = int((base_time + timedelta(minutes=minute_offset + i)).timestamp())
        candles.append(
            Candle(
                time=ts,
                open=open_p,
                high=high_p,
                low=low_p,
                close=close_p,
                volume=10.0
            )
        )
    return candles


# 1. Long and Short Normalization
def test_long_and_short_normalization():
    # Long: Entry 60000, SL 59000 (risk = 1000)
    # Price 62500 -> +2.5R, Price 58000 -> -2.0R
    assert normalize_r(62500.0, 60000.0, 1000.0, "Long") == 2.5
    assert normalize_r(58000.0, 60000.0, 1000.0, "Long") == -2.0

    # Short: Entry 60000, SL 61000 (risk = 1000)
    # Price 57500 -> +2.5R, Price 62000 -> -2.0R
    assert normalize_r(57500.0, 60000.0, 1000.0, "Short") == 2.5
    assert normalize_r(62000.0, 60000.0, 1000.0, "Short") == -2.0


# 2. Entry-Based R Metrics
def test_entry_based_r_metrics():
    base_time = datetime(2026, 10, 20, 12, 0, 0, tzinfo=timezone.utc)
    inp = PostExitAnalysisInput(
        execution_id=1,
        direction="Long",
        entry_price=60000.0,
        initial_sl=59000.0,  # 1R = 1000
        exit_datetime_utc=base_time
    )

    # 240 candles: low dips to 59200 (-0.8R), high reaches 63000 (+3.0R), final close 62000 (+2.0R)
    candles = []
    for i in range(240):
        ts = int((base_time + timedelta(minutes=1 + i)).timestamp())
        if i == 100:
            high_p, low_p, close_p = 63000.0, 60000.0, 62500.0
        elif i == 20:
            high_p, low_p, close_p = 60500.0, 59200.0, 59800.0
        elif i == 239:
            high_p, low_p, close_p = 62500.0, 60000.0, 62000.0
        else:
            high_p, low_p, close_p = 61000.0, 60000.0, 60500.0
        candles.append(Candle(time=ts, open=60000.0, high=high_p, low=low_p, close=close_p))

    mres = MarketDataResult(candles=candles, provider="binance_spot", symbol="BTCUSDT", interval="1m", is_complete=True)
    out = analyze_post_exit(inp, mres)

    assert out.status == "ready"
    assert out.best_r_from_entry == 3.0
    assert out.worst_r_from_entry == -0.8
    assert out.r_at_4h_from_entry == 2.0


# 3. Exit-Based Movement Metrics
def test_exit_based_movement_metrics():
    base_time = datetime(2026, 10, 20, 12, 0, 0, tzinfo=timezone.utc)
    inp = PostExitAnalysisInput(
        execution_id=2,
        direction="Long",
        entry_price=60000.0,
        initial_sl=59000.0,  # 1R = 1000
        actual_exit_price=60500.0,  # Exited at +0.5R
        exit_datetime_utc=base_time
    )

    # After exit (60500), peak is 62500, trough is 59500, close is 61500
    candles = []
    for i in range(240):
        ts = int((base_time + timedelta(minutes=1 + i)).timestamp())
        if i == 50:
            high_p, low_p, close_p = 62500.0, 60400.0, 62000.0
        elif i == 10:
            high_p, low_p, close_p = 60500.0, 59500.0, 59800.0
        elif i == 239:
            high_p, low_p, close_p = 61800.0, 60400.0, 61500.0
        else:
            high_p, low_p, close_p = 60600.0, 60400.0, 60500.0
        candles.append(Candle(time=ts, open=60500.0, high=high_p, low=low_p, close=close_p))

    mres = MarketDataResult(candles=candles, provider="binance_spot", symbol="BTCUSDT", interval="1m", is_complete=True)
    out = analyze_post_exit(inp, mres)

    assert out.post_exit_mfe_r == 2.0
    assert out.post_exit_mae_r == 1.0
    assert out.post_exit_change_at_4h_r == 1.0


# 4. Difference between Entry and Exit baseline after a -1R Stop Loss
def test_difference_between_entry_and_exit_baseline_after_sl():
    base_time = datetime(2026, 10, 20, 12, 0, 0, tzinfo=timezone.utc)
    inp = PostExitAnalysisInput(
        execution_id=3,
        direction="Long",
        entry_price=100.0,
        initial_sl=90.0,  # 1R = 10
        actual_exit_price=90.0,  # Exited at SL (-1.0R)
        exit_datetime_utc=base_time,
        exit_reason="Stop Loss"
    )

    # In next 4 hours, price falls to 85, then rallies to 110, final close 105
    candles = []
    for i in range(240):
        ts = int((base_time + timedelta(minutes=1 + i)).timestamp())
        if i == 150:
            high_p, low_p, close_p = 110.0, 89.0, 108.0
        elif i == 10:
            high_p, low_p, close_p = 90.0, 85.0, 86.0
        elif i == 239:
            high_p, low_p, close_p = 106.0, 89.0, 105.0
        else:
            high_p, low_p, close_p = 92.0, 89.0, 91.0
        candles.append(Candle(time=ts, open=90.0, high=high_p, low=low_p, close=close_p))

    mres = MarketDataResult(candles=candles, provider="binance_spot", symbol="BTCUSDT", interval="1m", is_complete=True)
    out = analyze_post_exit(inp, mres)

    # Entry-Anchored:
    # Best R from Entry: (110 - 100) / 10 = +1.0R
    # Worst R from Entry: (85 - 100) / 10 = -1.5R
    # R at 4h from Entry: (105 - 100) / 10 = +0.5R
    assert out.best_r_from_entry == 1.0
    assert out.worst_r_from_entry == -1.5
    assert out.r_at_4h_from_entry == 0.5

    # Post-Exit Movement from Exit Price (90):
    # Favorable movement (MFE from exit): (110 - 90) / 10 = +2.0R
    # Adverse movement (MAE from exit): (90 - 85) / 10 = 0.5R
    # Change at 4h from exit: (105 - 90) / 10 = +1.5R
    assert out.post_exit_mfe_r == 2.0
    assert out.post_exit_mae_r == 0.5
    assert out.post_exit_change_at_4h_r == 1.5


# 5. BE + TP Touch Scenario
def test_be_scenario_tp_reached():
    base_time = datetime(2026, 10, 20, 12, 0, 0, tzinfo=timezone.utc)
    inp = PostExitAnalysisInput(
        execution_id=5,
        direction="Long",
        entry_price=60000.0,
        initial_sl=59000.0,
        planned_tp=62000.0,
        actual_exit_price=60000.0,
        exit_datetime_utc=base_time,
        exit_reason="Break-even Stop"
    )

    candles = []
    for i in range(240):
        ts = int((base_time + timedelta(minutes=1 + i)).timestamp())
        p = 60000.0 + (i * 10.5)  # rises to 62500
        candles.append(Candle(time=ts, open=p, high=p + 5.0, low=p - 5.0, close=p))

    mres = MarketDataResult(candles=candles, provider="binance_spot", symbol="BTCUSDT", interval="1m", is_complete=True)
    out = analyze_post_exit(inp, mres)
    print("DEBUG STATUS REASON:", out.status_reason)
    assert out.status == "ready"
    assert out.tp_reached is True
    assert out.sl_reached is False
    assert "перевірити правила переведення позиції в BE" in out.summary_uk


# 6. SL + Return to Entry Scenario
def test_sl_scenario_return_to_entry():
    base_time = datetime(2026, 10, 20, 12, 0, 0, tzinfo=timezone.utc)
    inp = PostExitAnalysisInput(
        execution_id=6,
        direction="Long",
        entry_price=60000.0,
        initial_sl=59000.0,
        actual_exit_price=59000.0,
        exit_datetime_utc=base_time,
        exit_reason="Stop Loss"
    )

    # Price was 59000, recovers to 60500
    candles = []
    for i in range(240):
        ts = int((base_time + timedelta(minutes=1 + i)).timestamp())
        p = 59000.0 + (i * 7.0)
        candles.append(Candle(time=ts, open=p, high=p + 10.0, low=p - 10.0, close=p))

    mres = MarketDataResult(candles=candles, provider="binance_spot", symbol="BTCUSDT", interval="1m", is_complete=True)
    out = analyze_post_exit(inp, mres)
    print("DEBUG STATUS REASON:", out.status_reason)
    assert out.status == "ready"
    assert out.return_to_entry is True
    assert "повернулася до початкового Entry" in out.summary_uk
    assert "не підтвердження помилки" in out.summary_uk


# 7. TP and SL in one candle -> Ambiguity
def test_tp_and_sl_in_single_candle():
    base_time = datetime(2026, 10, 20, 12, 0, 0, tzinfo=timezone.utc)
    inp = PostExitAnalysisInput(
        execution_id=7,
        direction="Long",
        entry_price=60000.0,
        initial_sl=59000.0,
        planned_tp=62000.0,
        exit_datetime_utc=base_time
    )

    candles = []
    for i in range(240):
        ts = int((base_time + timedelta(minutes=1 + i)).timestamp())
        if i == 15:
            # Huge flash candle reaching both 62500 and 58500
            candles.append(Candle(time=ts, open=60000.0, high=62500.0, low=58500.0, close=60000.0))
        else:
            candles.append(Candle(time=ts, open=60000.0, high=60100.0, low=59900.0, close=60000.0))

    mres = MarketDataResult(candles=candles, provider="binance_spot", symbol="BTCUSDT", interval="1m", is_complete=True)
    out = analyze_post_exit(inp, mres)

    assert out.status == "needs_review"
    assert out.order_ambiguous is True
    assert "неоднозначний" in out.status_reason.lower()


# 8. Missing Initial SL Validation
def test_missing_initial_sl():
    is_valid, err_uk, _ = validate_analysis_parameters("Long", 60000.0, 0.0)
    assert is_valid is False
    assert "Entry та Initial SL мають бути додатними" in err_uk


# 9. Missing Exit Price Handling
def test_missing_exit_price_keeps_exit_movement_none():
    base_time = datetime(2026, 10, 20, 12, 0, 0, tzinfo=timezone.utc)
    inp = PostExitAnalysisInput(
        execution_id=9,
        direction="Long",
        entry_price=60000.0,
        initial_sl=59000.0,
        actual_exit_price=None,  # No exit price provided
        exit_datetime_utc=base_time
    )

    candles = make_mock_candles(base_time, 240, 60000.0, 61000.0, 59500.0, 60500.0)
    mres = MarketDataResult(candles=candles, provider="binance_spot", symbol="BTCUSDT", interval="1m", is_complete=True)
    out = analyze_post_exit(inp, mres)
    print("DEBUG STATUS REASON:", out.status_reason)
    assert out.status == "ready"
    assert out.best_r_from_entry is not None
    assert out.worst_r_from_entry is not None
    assert out.post_exit_mfe_r is None
    assert out.post_exit_mae_r is None
    assert out.post_exit_change_at_4h_r is None


# 10. Missing Exit Time
def test_missing_exit_time():
    ex = Execution(
        direction="Long",
        entry_date=date(2026, 10, 20),
        entry_time="10:00",
        exit_date=date(2026, 10, 20),
        exit_time=None  # Missing
    )
    dt = parse_execution_exit_datetime(ex)
    assert dt is None


# 11. Incomplete OHLC Data (Missing candles)
def test_incomplete_ohlc_data():
    base_time = datetime(2026, 10, 20, 12, 0, 0, tzinfo=timezone.utc)
    inp = PostExitAnalysisInput(
        execution_id=11,
        direction="Long",
        entry_price=60000.0,
        initial_sl=59000.0,
        exit_datetime_utc=base_time
    )

    # Only 180 candles instead of 240
    candles = make_mock_candles(base_time, 180, 60000.0, 60500.0, 59800.0, 60200.0)
    mres = MarketDataResult(candles=candles, provider="binance_spot", symbol="BTCUSDT", interval="1m", is_complete=False)
    out = analyze_post_exit(inp, mres)

    assert out.status == "incomplete_data"
    assert "Неповні дані ринку" in out.status_reason
    assert out.order_ambiguous is True


# 12. Partial Candle at Exit Minute is Excluded
def test_partial_candle_at_exit_minute_excluded():
    # Exit at 15:42:35
    exit_dt = datetime(2026, 10, 20, 15, 42, 35, tzinfo=timezone.utc)
    inp = PostExitAnalysisInput(
        execution_id=12,
        direction="Long",
        entry_price=60000.0,
        initial_sl=59000.0,
        exit_datetime_utc=exit_dt
    )

    # Minute 15:42 has a spike to 65000 (pre-exit movement)
    ts_1542 = int(datetime(2026, 10, 20, 15, 42, 0, tzinfo=timezone.utc).timestamp())
    partial_candle = Candle(time=ts_1542, open=60000.0, high=65000.0, low=59000.0, close=60000.0)

    # 240 post-exit candles start at 15:43:00 with normal high 60800
    ts_1543 = int(datetime(2026, 10, 20, 15, 43, 0, tzinfo=timezone.utc).timestamp())
    post_candles = [
        Candle(time=ts_1543 + (i * 60), open=60000.0, high=60800.0, low=59800.0, close=60500.0)
        for i in range(240)
    ]

    all_candles = [partial_candle] + post_candles
    mres = MarketDataResult(candles=all_candles, provider="binance_spot", symbol="BTCUSDT", interval="1m", is_complete=True)
    out = analyze_post_exit(inp, mres)

    # The 65000 spike from 15:42 MUST NOT count towards best_r_from_entry!
    # Post-exit peak was 60800 -> +0.8R (NOT +5.0R)
    assert out.best_r_from_entry == 0.8
    assert out.coverage_candles_count == 240
    assert out.coverage_start_utc == datetime(2026, 10, 20, 15, 43, 0, tzinfo=timezone.utc)


# 13. Partial Candle at 4-Hour Boundary Excluded
def test_candle_beyond_4h_boundary_excluded():
    base_time = datetime(2026, 10, 20, 12, 0, 0, tzinfo=timezone.utc)
    inp = PostExitAnalysisInput(
        execution_id=13,
        direction="Long",
        entry_price=60000.0,
        initial_sl=59000.0,
        exit_datetime_utc=base_time
    )

    # 240 regular candles with high 60500
    candles = make_mock_candles(base_time, 240, 60000.0, 60500.0, 59800.0, 60200.0)
    # 241st candle at minute 241 has spike to 70000
    spike_ts = int((base_time + timedelta(minutes=241)).timestamp())
    candles.append(Candle(time=spike_ts, open=60200.0, high=70000.0, low=60000.0, close=69000.0))

    mres = MarketDataResult(candles=candles, provider="binance_spot", symbol="BTCUSDT", interval="1m", is_complete=True)
    out = analyze_post_exit(inp, mres)

    assert out.coverage_candles_count == 240
    assert out.best_r_from_entry == 0.5  # 70000 is ignored as it is outside the 4h window


# 14. DST and Timezone Conversions (Europe/Kyiv)
def test_kyiv_dst_timezone_conversions():
    # Summer (July): DST active -> UTC+3
    ex_summer = Execution(
        direction="Long",
        entry_date=date(2026, 7, 15),
        entry_time="14:30",
        exit_date=date(2026, 7, 15),
        exit_time="16:00",
        timezone="Europe/Kyiv"
    )
    dt_summer = parse_execution_exit_datetime(ex_summer)
    # 16:00 Kyiv time in July (UTC+3) must be 13:00 UTC
    assert dt_summer == datetime(2026, 7, 15, 13, 0, 0, tzinfo=timezone.utc)

    # Winter (December): Standard time -> UTC+2
    ex_winter = Execution(
        direction="Long",
        entry_date=date(2026, 12, 10),
        entry_time="14:30",
        exit_date=date(2026, 12, 10),
        exit_time="16:00",
        timezone="Europe/Kyiv"
    )
    dt_winter = parse_execution_exit_datetime(ex_winter)
    # 16:00 Kyiv time in December (UTC+2) must be 14:00 UTC
    assert dt_winter == datetime(2026, 12, 10, 14, 0, 0, tzinfo=timezone.utc)


# 15. Price Validation for Long/Short
def test_price_validation_long_and_short():
    # Long: SL above entry -> INVALID
    ok1, err1, _ = validate_analysis_parameters("Long", 60000.0, 60500.0)
    assert ok1 is False
    assert "повинен бути суворо нижче" in err1

    # Short: SL below entry -> INVALID
    ok2, err2, _ = validate_analysis_parameters("Short", 60000.0, 59500.0)
    assert ok2 is False
    assert "повинен бути суворо вище" in err2

    # Negative price -> INVALID
    ok3, err3, _ = validate_analysis_parameters("Long", -100.0, 50.0)
    assert ok3 is False


# 16. Absence of Judgmental Words in Summaries
def test_absence_of_judgmental_words_in_summaries():
    forbidden_words = ["передчасн", "помилков", "поспішив", "треба було", "правильним"]
    base_time = datetime(2026, 10, 20, 12, 0, 0, tzinfo=timezone.utc)

    # Test BE scenario
    inp_be = PostExitAnalysisInput(
        execution_id=161,
        direction="Long",
        entry_price=60000.0,
        initial_sl=59000.0,
        planned_tp=62000.0,
        actual_exit_price=60000.0,
        exit_datetime_utc=base_time,
        exit_reason="Break-even Stop"
    )
    candles_be = make_mock_candles(base_time, 240, 60000.0, 62500.0, 59800.0, 62000.0)
    out_be = analyze_post_exit(inp_be, MarketDataResult(candles=candles_be, provider="binance_spot", symbol="BTCUSDT", interval="1m", is_complete=True))

    for word in forbidden_words:
        assert word not in out_be.summary_uk.lower()

    # Test SL scenario
    inp_sl = PostExitAnalysisInput(
        execution_id=162,
        direction="Long",
        entry_price=60000.0,
        initial_sl=59000.0,
        actual_exit_price=59000.0,
        exit_datetime_utc=base_time,
        exit_reason="Stop Loss"
    )
    candles_sl = make_mock_candles(base_time, 240, 59000.0, 61000.0, 58500.0, 60500.0)
    out_sl = analyze_post_exit(inp_sl, MarketDataResult(candles=candles_sl, provider="binance_spot", symbol="BTCUSDT", interval="1m", is_complete=True))

    for word in forbidden_words:
        assert word not in out_sl.summary_uk.lower()


# 17. Absence of Changes to Realized R
def test_absence_of_changes_to_realized_r():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    db = Session()

    acc = Account(name="Test Acc", provider="FTMO", account_type="prop_challenge", initial_balance=100000.0, currency="USD")
    db.add(acc)
    db.commit()

    idea = TradingIdea(client_id="test-r", instrument="BTCUSDT", instrument_category="Crypto", status="closed")
    db.add(idea)
    db.commit()

    ex = Execution(
        idea_id=idea.id,
        account_id=acc.id,
        direction="Long",
        entry_date=date(2026, 10, 20),
        entry_time="10:00",
        exit_date=date(2026, 10, 20),
        exit_time="11:30",
        actual_risk_pct=1.0,
        realized_r=-1.0,  # Realized R
        result="Lose",
        exit_reason="Stop Loss"
    )
    db.add(ex)
    db.commit()

    base_time = datetime(2026, 10, 20, 8, 30, 0, tzinfo=timezone.utc)
    mock_candles = make_mock_candles(base_time, 240, 60000.0, 65000.0, 58000.0, 64000.0)

    # Run analysis
    res = run_post_exit_for_execution(
        db,
        ex.id,
        entry_price=60000.0,
        initial_sl=59000.0,
        mock_candles=mock_candles
    )

    # Re-query execution from database
    db_ex = db.query(Execution).filter(Execution.id == ex.id).first()
    # Realized R MUST NEVER BE OVERWRITTEN OR MODIFIED
    assert db_ex.realized_r == -1.0
    assert db_ex.result == "Lose"
    db.close()


# 18. Demo Mode Isolation
def test_demo_mode_isolation():
    demo = get_demo_preview()
    assert demo["is_demo"] is True
    assert demo["execution_id"] == 0
    assert "Demo" in demo["account_name"]
    assert "best_r_from_entry" in demo
    assert demo["best_r_from_entry"] >= 2.0
    assert "post_exit_mfe_r" in demo


# 19. Regression Test: Closed Native BTCUSDT Execution without exit_date and exit_time MUST remain visible
def test_closed_native_btcusdt_without_exit_datetime_remains_visible_in_candidates():
    from backend.database import Base
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(bind=engine)
    db = TestingSession()

    try:
        # Create Native account
        acc = Account(name="Key Funding", provider="FTMO", account_type="prop_challenge", initial_balance=100000.0, currency="USD")
        db.add(acc)
        db.commit()

        # Create BTCUSDT idea
        idea = TradingIdea(client_id="test-idea-8", instrument="BTCUSDT", instrument_category="Crypto", status="closed")
        db.add(idea)
        db.commit()

        # Closed execution WITHOUT exit_date and exit_time (like historical Execution #8)
        ex_closed_no_dt = Execution(
            idea_id=idea.id,
            account_id=acc.id,
            direction="Long",
            entry_date=date(2026, 10, 20),
            result="Win",
            realized_r=2.0,
            actual_risk_pct=1.0,
            exit_date=None,
            exit_time=None
        )
        db.add(ex_closed_no_dt)

        # Open execution (must NOT be included in candidates)
        ex_open = Execution(
            idea_id=idea.id,
            account_id=acc.id,
            direction="Long",
            entry_date=date(2026, 10, 20),
            result="Open",
            realized_r=None,
            actual_risk_pct=1.0,
            exit_date=None,
            exit_time=None
        )
        db.add(ex_open)

        # Missed execution (must NOT be included in candidates)
        ex_missed = Execution(
            idea_id=idea.id,
            account_id=acc.id,
            direction="Long",
            entry_date=date(2026, 10, 20),
            result="Missed",
            realized_r=None,
            actual_risk_pct=1.0,
            exit_date=None,
            exit_time=None
        )
        db.add(ex_missed)
        db.commit()

        # Query candidates
        candidates = get_post_exit_candidates(db)
        cand_ids = [c["execution_id"] for c in candidates]

        # Assert closed execution is included
        assert ex_closed_no_dt.id in cand_ids, "Closed Native BTCUSDT Execution without exit date/time must remain in candidates!"
        ex8_cand = next(c for c in candidates if c["execution_id"] == ex_closed_no_dt.id)
        assert ex8_cand["status"] == "insufficient_data"
        assert ex8_cand["symbol"] == "BTCUSDT"
        assert ex8_cand["result"] == "Win"
        assert ex8_cand["realized_r"] == 2.0
        assert ex8_cand["exit_date"] is None
        assert ex8_cand["exit_time"] is None

        # Assert open and missed executions are excluded
        assert ex_open.id not in cand_ids, "Open execution must NOT be included as a post-exit candidate!"
        assert ex_missed.id not in cand_ids, "Missed execution must NOT be included as a post-exit candidate!"
    finally:
        db.close()

