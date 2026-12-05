import pytest
import uuid
from datetime import date
from sqlalchemy.orm import Session
from backend.models.account import Account
from backend.models.catalogs import Strategy, SetupFactor
from backend.models.trade import TradingIdea, Execution
from backend.models.import_batch import ImportBatch, ImportRecord
from backend.services.analytics_service import (
    get_analytics_overview,
    query_analytics_dataset,
)

def test_data_quality_undated_executions_isolated(db_session: Session):
    """Verify that an undated closed execution is correctly surfaced in undated_executions."""
    acc = Account(
        name="Key Funding",
        provider="Prop Firm",
        account_type="Prop Funded",
        currency="USD",
        initial_balance=100000.0,
        is_active=True
    )
    db_session.add(acc)
    db_session.commit()

    strat = Strategy(name="SMC", is_active=True)
    db_session.add(strat)
    db_session.commit()

    # Create Trade Idea
    idea = TradingIdea(
        client_id=str(uuid.uuid4()),
        instrument="BTCUSDT",
        instrument_category="Crypto",
        title="BTC Test Trade",
        status="closed",
        strategy_id=strat.id
    )
    db_session.add(idea)
    db_session.commit()

    # Native Execution with confirmed exit date
    ex_dated = Execution(
        idea_id=idea.id,
        account_id=acc.id,
        direction="Long",
        entry_date=date(2026, 10, 10),
        exit_date=date(2026, 10, 11),
        result="Win",
        realized_r=1.5,
        actual_risk_pct=1.0
    )

    # Native Execution WITHOUT exit date (simulating Execution #8)
    ex_undated = Execution(
        idea_id=idea.id,
        account_id=acc.id,
        direction="Long",
        entry_date=date(2026, 10, 20),
        exit_date=None,
        result="Win",
        realized_r=2.0,
        actual_risk_pct=1.0
    )

    # Open Execution (should NOT be flagged as missing exit date)
    ex_open = Execution(
        idea_id=idea.id,
        account_id=acc.id,
        direction="Short",
        entry_date=date(2026, 10, 25),
        exit_date=None,
        result="Open",
        realized_r=None,
        actual_risk_pct=1.0
    )

    db_session.add_all([ex_dated, ex_undated, ex_open])
    db_session.commit()

    # 1. Native scope
    ov_native = get_analytics_overview(db_session, trade_source="native")
    sample = ov_native["sample_info"]
    undated = sample.get("undated_executions", [])
    
    # Must only flag ex_undated (not ex_dated, not ex_open)
    assert len(undated) == 1
    assert undated[0]["id"] == ex_undated.id
    assert undated[0]["instrument"] == "BTCUSDT"
    assert undated[0]["account_name"] == "Key Funding"
    assert undated[0]["result"] == "Win"
    assert undated[0]["realized_r"] == 2.0
    assert sample["excluded_no_date"] == 1
    assert sample["open_executions"] == 1

    # 2. Account filter match
    ov_acc = get_analytics_overview(db_session, trade_source="native", account_id=acc.id)
    assert len(ov_acc["sample_info"].get("undated_executions", [])) == 1

    # 3. Account filter mismatch (e.g. non-existent account 999)
    ov_other = get_analytics_overview(db_session, trade_source="native", account_id=999)
    assert len(ov_other["sample_info"].get("undated_executions", [])) == 0

    # 4. Active date filter: start_date after ex_dated (e.g. 2026-10-15)
    # Undated execution period is indeterminate, so it must still appear in undated_executions for user action
    ov_date_filtered = get_analytics_overview(db_session, trade_source="native", start_date=date(2026, 10, 15))
    assert len(ov_date_filtered["sample_info"].get("undated_executions", [])) == 1

    # 5. Fix the issue: user assigns an exit date
    ex_undated.exit_date = date(2026, 10, 21)
    db_session.commit()

    ov_fixed = get_analytics_overview(db_session, trade_source="native")
    assert len(ov_fixed["sample_info"].get("undated_executions", [])) == 0
    assert ov_fixed["sample_info"]["excluded_no_date"] == 0

def test_data_quality_imported_trades_not_flagged_as_undated(db_session: Session):
    """
    Verify that historical Notion imported trades (which have historical_trade_date fallback)
    are NOT erroneously flagged as undated executions.
    """
    acc = Account(
        name="Import Account",
        provider="Prop Firm",
        account_type="Prop Funded",
        currency="USD",
        initial_balance=100000.0,
        is_active=True
    )
    db_session.add(acc)
    db_session.commit()

    batch = ImportBatch(
        filename="notion_export.csv",
        file_format="csv",
        file_size=1024,
        file_hash="test_hash_123",
        total_rows=1,
        status="completed"
    )
    db_session.add(batch)
    db_session.commit()

    idea = TradingIdea(
        client_id=str(uuid.uuid4()),
        instrument="NDX100",
        instrument_category="Indices",
        title="Imported Idea",
        status="closed"
    )
    db_session.add(idea)
    db_session.commit()

    ex = Execution(
        idea_id=idea.id,
        account_id=acc.id,
        direction="Short",
        entry_date=date(2026, 8, 20),
        exit_date=None,  # No exit date in Notion
        result="Win",
        realized_r=3.0,
        actual_risk_pct=1.0
    )
    db_session.add(ex)
    db_session.commit()

    rec = ImportRecord(
        batch_id=batch.id,
        row_index=1,
        raw_data="{}",
        status="imported",
        created_idea_id=idea.id,
        created_execution_id=ex.id
    )
    db_session.add(rec)
    db_session.commit()

    # Query overview for imported
    ov_imp = get_analytics_overview(db_session, trade_source="imported")
    sample = ov_imp["sample_info"]
    # Fallback date applies, so excluded_no_date must be 0 and undated_executions must be empty
    assert sample["with_fallback_date"] == 1
    assert sample["excluded_no_date"] == 0
    assert len(sample.get("undated_executions", [])) == 0
