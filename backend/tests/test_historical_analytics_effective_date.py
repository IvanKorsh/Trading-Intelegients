import pytest
from datetime import date, timedelta
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.database import Base
from backend.models.account import Account
from backend.models.trade import TradingIdea, Execution
from backend.models.import_batch import ImportBatch, ImportRecord
from backend.services.analytics.effective_date import (
    resolve_effective_analytics_date,
    get_effective_date_sql_expressions,
)
from backend.services.analytics_service import (
    query_analytics_dataset,
    get_analytics_overview,
    get_analytics_performance,
    get_analytics_calendar,
    get_analytics_breakdowns,
)


@pytest.fixture
def analytics_db():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    db = Session()

    # Create Accounts
    acc1 = Account(id=1, name="FundingPips Acc-6", provider="FundingPips", account_type="Prop Funded", initial_balance=10000.0, currency="USD", default_risk_pct=1.0, is_active=True)
    acc2 = Account(id=2, name="Key Funding", provider="KeyFunding", account_type="Prop Funded", initial_balance=5000.0, currency="USD", default_risk_pct=1.0, is_active=True)
    db.add_all([acc1, acc2])
    db.commit()

    # Create ImportBatch
    b = ImportBatch(id=1, filename="notion_archive.zip", file_format="zip", file_size=1000, file_hash="hash1", status="completed", total_rows=100, imported_executions_count=80)
    db.add(b)
    db.commit()

    yield db
    db.close()


def test_effective_date_rules(analytics_db):
    """
    Requirements 1, 2, 3, 4, 5:
    1. Closed Execution with exit_date -> exit_date
    2. Imported Closed Execution without exit_date, with entry_date -> entry_date (historical_trade_date)
    3. Regular Closed Execution without exit_date -> None (missing)
    4. OPEN Execution -> None (missing)
    5. Imported Execution without confirmed date -> None (missing)
    """
    # 1. Closed with exit_date
    d, src = resolve_effective_analytics_date(
        exit_date=date(2026, 10, 20),
        entry_date=date(2026, 10, 19),
        is_imported=False,
        result="Win",
        realized_r=2.0
    )
    assert d == date(2026, 10, 20)
    assert src == "exit_date"

    # 2. Imported Closed without exit_date, with entry_date
    d, src = resolve_effective_analytics_date(
        exit_date=None,
        entry_date=date(2026, 8, 20),
        is_imported=True,
        result="Win",
        realized_r=1.5
    )
    assert d == date(2026, 8, 20)
    assert src == "historical_trade_date"

    # 3. Regular native closed without exit_date -> NO fallback
    d, src = resolve_effective_analytics_date(
        exit_date=None,
        entry_date=date(2026, 10, 20),
        is_imported=False,
        result="Win",
        realized_r=2.0
    )
    assert d is None
    assert src == "missing"

    # 4. OPEN Execution -> NO fallback
    d, src = resolve_effective_analytics_date(
        exit_date=None,
        entry_date=date(2026, 10, 20),
        is_imported=True,
        result="Open",
        realized_r=None
    )
    assert d is None
    assert src == "missing"

    # 5. Imported without confirmed date
    d, src = resolve_effective_analytics_date(
        exit_date=None,
        entry_date=None,
        is_imported=True,
        result="Win",
        realized_r=1.0
    )
    assert d is None
    assert src == "missing"


def test_multiple_executions_same_day_and_be_handling(analytics_db):
    """
    Requirements 6, 7, 8:
    6. Multiple executions on the same day
    7. BE / 0R handling
    8. NULL Realized R handling
    """
    db = analytics_db
    import uuid

    ti = TradingIdea(id=1, client_id=str(uuid.uuid4()), instrument="EURUSD", instrument_category="Forex", status="closed")
    db.add(ti)
    db.flush()

    # 3 executions on 2026-08-20: +2R, -1R, 0R (BE)
    e1 = Execution(id=1, idea_id=ti.id, account_id=1, direction="Long", entry_date=date(2026, 8, 20), actual_risk_pct=1.0, realized_r=2.0, result="Win")
    e2 = Execution(id=2, idea_id=ti.id, account_id=1, direction="Short", entry_date=date(2026, 8, 20), actual_risk_pct=1.0, realized_r=-1.0, result="Lose")
    e3 = Execution(id=3, idea_id=ti.id, account_id=1, direction="Long", entry_date=date(2026, 8, 20), actual_risk_pct=1.0, realized_r=0.0, result="BE")
    # 1 execution with NULL Realized R
    e4 = Execution(id=4, idea_id=ti.id, account_id=1, direction="Long", entry_date=date(2026, 8, 20), actual_risk_pct=1.0, realized_r=None, result="Win")

    db.add_all([e1, e2, e3, e4])
    db.flush()

    # Mark as imported
    for ex_id in (1, 2, 3, 4):
        db.add(ImportRecord(batch_id=1, row_index=ex_id, source_id=f"row_{ex_id}", status="imported", created_execution_id=ex_id, raw_data="{}"))
    db.commit()

    ov = get_analytics_overview(db, account_id=1)
    s = ov["sample_info"]
    assert s["eligible_closed_with_r"] == 3
    assert s["excluded_null_r"] == 1
    assert s["with_fallback_date"] == 3
    assert s["excluded_no_date"] == 0

    # Net R = 2.0 - 1.0 + 0.0 = 1.0R
    assert ov["core_metrics"]["net_r"] == 1.0
    assert ov["core_metrics"]["total_be"] == 1

    cal = get_analytics_calendar(db, year=2026, month=8, account_id=1)
    day = cal["days"]["2026-08-20"]
    assert day["trades_count"] == 3
    assert day["net_r"] == 1.0
    assert day["wins"] == 1
    assert day["losses"] == 1
    assert day["be"] == 1
    assert day["has_fallback_dates"] is True


def test_two_accounts_separation(analytics_db):
    """
    Requirement 9: Separate analytics for two accounts without cross-talk
    """
    db = analytics_db
    import uuid

    ti = TradingIdea(id=1, client_id=str(uuid.uuid4()), instrument="EURUSD", instrument_category="Forex", status="closed")
    db.add(ti)
    db.flush()

    # Account 1: +5.0R
    e1 = Execution(id=1, idea_id=ti.id, account_id=1, direction="Long", entry_date=date(2026, 8, 10), actual_risk_pct=1.0, realized_r=5.0, result="Win")
    # Account 2: -2.0R
    e2 = Execution(id=2, idea_id=ti.id, account_id=2, direction="Short", entry_date=date(2026, 8, 10), actual_risk_pct=1.0, realized_r=-2.0, result="Lose")
    db.add_all([e1, e2])
    db.flush()

    db.add(ImportRecord(batch_id=1, row_index=1, source_id="row_1", status="imported", created_execution_id=1, raw_data="{}"))
    db.add(ImportRecord(batch_id=1, row_index=2, source_id="row_2", status="imported", created_execution_id=2, raw_data="{}"))
    db.commit()

    ov1 = get_analytics_overview(db, account_id=1)
    ov2 = get_analytics_overview(db, account_id=2)

    assert ov1["core_metrics"]["net_r"] == 5.0
    assert ov2["core_metrics"]["net_r"] == -2.0

    pf1 = get_analytics_performance(db, account_id=1)
    pf2 = get_analytics_performance(db, account_id=2)
    assert len(pf1["equity_curve"]) == 1
    assert len(pf2["equity_curve"]) == 1
    assert pf1["equity_curve"][0]["cum_r"] == 5.0
    assert pf2["equity_curve"][0]["cum_r"] == -2.0


def test_rolling_expectancy_and_drawdown(analytics_db):
    """
    Requirements 12, 13, 14:
    12. Rolling Expectancy with sufficient sample (>= 20 trades)
    13. Drawdown calculation
    14. Timeseries range of the curve
    """
    db = analytics_db
    import uuid

    ti = TradingIdea(id=1, client_id=str(uuid.uuid4()), instrument="EURUSD", instrument_category="Forex", status="closed")
    db.add(ti)
    db.flush()

    # Create 25 imported executions
    execs = []
    records = []
    for i in range(1, 26):
        ex = Execution(
            id=i,
            idea_id=ti.id,
            account_id=1,
            direction="Long",
            entry_date=date(2026, 8, i if i <= 30 else 30),
            actual_risk_pct=1.0,
            realized_r=1.0 if i % 2 == 1 else -0.5,
            result="Win" if i % 2 == 1 else "Lose"
        )
        execs.append(ex)
        records.append(ImportRecord(batch_id=1, row_index=i, source_id=f"r_{i}", status="imported", created_execution_id=i, raw_data="{}"))

    db.add_all(execs)
    db.flush()
    db.add_all(records)
    db.commit()

    pf = get_analytics_performance(db, account_id=1)
    assert len(pf["equity_curve"]) == 25
    assert pf["equity_curve"][0]["date"] == "2026-08-01"
    assert pf["equity_curve"][-1]["date"] == "2026-08-25"

    # Rolling expectancy series should have 25 - 20 + 1 = 6 points
    assert len(pf["rolling_expectancy_series"]) == 6
    assert pf["max_drawdown"] is not None
    assert pf["max_drawdown"]["depth_r"] > 0
    assert pf["max_drawdown"]["peak_date"] is not None
    assert pf["max_drawdown"]["trough_date"] is not None

    ov = get_analytics_overview(db, account_id=1)
    assert ov["progress_metric"]["rolling_expectancy_20"] is not None
    assert ov["progress_metric"]["trend"] != "insufficient_data"


def test_date_range_filtering_and_calendar_transitions(analytics_db):
    """
    Requirements 10, 11:
    10. Filter by start_date and end_date
    11. Transition between months (August, September, October)
    """
    db = analytics_db
    import uuid

    ti = TradingIdea(id=1, client_id=str(uuid.uuid4()), instrument="EURUSD", instrument_category="Forex", status="closed")
    db.add(ti)
    db.flush()

    # August trade
    e_aug = Execution(id=1, idea_id=ti.id, account_id=1, direction="Long", entry_date=date(2026, 8, 15), actual_risk_pct=1.0, realized_r=2.0, result="Win")
    # September trade
    e_sep = Execution(id=2, idea_id=ti.id, account_id=1, direction="Long", entry_date=date(2026, 9, 15), actual_risk_pct=1.0, realized_r=-1.0, result="Lose")
    # October trade (with actual exit_date)
    e_oct = Execution(id=3, idea_id=ti.id, account_id=1, direction="Long", entry_date=date(2026, 10, 5), exit_date=date(2026, 10, 6), actual_risk_pct=1.0, realized_r=3.0, result="Win")

    db.add_all([e_aug, e_sep, e_oct])
    db.flush()

    db.add(ImportRecord(batch_id=1, row_index=1, source_id="row_1", status="imported", created_execution_id=1, raw_data="{}"))
    db.add(ImportRecord(batch_id=1, row_index=2, source_id="row_2", status="imported", created_execution_id=2, raw_data="{}"))
    # Trade 3 is native with exit_date
    db.commit()

    # 1. Check all months in calendar
    c_aug = get_analytics_calendar(db, year=2026, month=8, account_id=1)
    assert c_aug["monthly_summary"]["net_r"] == 2.0

    c_sep = get_analytics_calendar(db, year=2026, month=9, account_id=1)
    assert c_sep["monthly_summary"]["net_r"] == -1.0

    c_oct = get_analytics_calendar(db, year=2026, month=10, account_id=1)
    assert c_oct["monthly_summary"]["net_r"] == 3.0

    # 2. Check Monthly Performance breakdown
    bk = get_analytics_breakdowns(db, account_id=1)
    months_map = {m["key"]: m for m in bk["by_month"]}
    assert "2026-08" in months_map
    assert "2026-09" in months_map
    assert "2026-10" in months_map

    # 3. Filter range: 2026-09-01 to 2026-10-31
    ov_filtered = get_analytics_overview(db, account_id=1, start_date=date(2026, 9, 1), end_date=date(2026, 10, 31))
    assert ov_filtered["sample_info"]["eligible_closed_with_r"] == 2
    assert ov_filtered["core_metrics"]["net_r"] == 2.0  # -1.0 + 3.0


def test_historical_import_matched_by_idea_id_when_created_execution_id_none(analytics_db):
    """
    Verifies that an execution belonging to an imported idea is correctly identified as historical
    even if ImportRecord.created_execution_id was left NULL (e.g., Row 97 / Execution 107).
    """
    db = analytics_db

    idea = TradingIdea(id=99, client_id="test-uuid-99", instrument="BTCUSDT", instrument_category="Crypto", status="closed")
    db.add(idea)
    db.flush()

    ex = Execution(
        id=99,
        idea_id=99,
        account_id=2,
        direction="Short",
        entry_date=date(2026, 10, 16),
        exit_date=None,
        actual_risk_pct=1.0,
        result="Lose",
        realized_r=-1.0,
    )
    db.add(ex)
    db.flush()

    # Import record with created_execution_id = None, but created_idea_id = 99
    db.add(
        ImportRecord(
            batch_id=1,
            row_index=97,
            source_id="row_97",
            status="imported",
            created_idea_id=99,
            created_execution_id=None,
            raw_data="{}",
        )
    )
    db.commit()

    data = query_analytics_dataset(db, account_id=2)
    records = data["closed_records"]
    assert len(records) == 1
    assert records[0]["is_imported"] is True
    assert records[0]["effective_date"] == date(2026, 10, 16)
    assert records[0]["effective_date_source"] == "historical_trade_date"

