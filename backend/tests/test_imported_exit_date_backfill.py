import pytest
from datetime import date

from backend.models.trade import Execution, TradingIdea
from backend.models.account import Account
from backend.models.import_batch import ImportBatch, ImportRecord
from backend.services.backfill_imported_exit_dates import run_backfill
from backend.services.delayed_review_service import check_execution_eligibility
from backend.services.analytics_service import get_analytics_overview


def test_backfill_lifecycle_and_invariants(db_session):
    db = db_session

    # Create test account
    acc = Account(name="Test Prop", provider="FTMO", account_type="Prop Challenge", currency="USD", default_risk_pct=1.0)
    db.add(acc)
    db.flush()

    # Create completed import batch
    batch = ImportBatch(
        filename="test.csv",
        file_format="csv",
        file_size=1024,
        file_hash="hash_backfill_test",
        status="completed",
        total_rows=3,
        imported_executions_count=3
    )
    db.add(batch)
    db.flush()

    # 1. Imported closed execution with NULL exit_date
    idea1 = TradingIdea(client_id="imp_1_1", instrument="EURUSD", instrument_category="Forex", status="closed")
    db.add(idea1)
    db.flush()
    ex1 = Execution(
        idea_id=idea1.id,
        account_id=acc.id,
        direction="Long",
        entry_date=date(2026, 8, 15),
        exit_date=None,
        actual_risk_pct=1.0,
        realized_r=2.0,
        result="Win"
    )
    db.add(ex1)
    db.flush()
    rec1 = ImportRecord(batch_id=batch.id, row_index=1, raw_data="{}", status="imported", created_execution_id=ex1.id)
    db.add(rec1)

    # 2. Imported closed execution with existing exit_date
    idea2 = TradingIdea(client_id="imp_1_2", instrument="GBPUSD", instrument_category="Forex", status="closed")
    db.add(idea2)
    db.flush()
    ex2 = Execution(
        idea_id=idea2.id,
        account_id=acc.id,
        direction="Short",
        entry_date=date(2026, 8, 16),
        exit_date=date(2026, 8, 17),
        actual_risk_pct=1.0,
        realized_r=-1.0,
        result="Lose"
    )
    db.add(ex2)
    db.flush()
    rec2 = ImportRecord(batch_id=batch.id, row_index=2, raw_data="{}", status="imported", created_execution_id=ex2.id)
    db.add(rec2)

    # 3. Native execution with NULL exit_date (mimicking Native #8)
    idea3 = TradingIdea(client_id="native_idea_1", instrument="BTCUSDT", instrument_category="Crypto", status="closed")
    db.add(idea3)
    db.flush()
    ex3 = Execution(
        idea_id=idea3.id,
        account_id=acc.id,
        direction="Long",
        entry_date=date(2026, 10, 20),
        exit_date=None,
        actual_risk_pct=1.0,
        realized_r=2.0,
        result="Win"
    )
    db.add(ex3)

    # 4. Imported open execution
    idea4 = TradingIdea(client_id="imp_1_3", instrument="AUDUSD", instrument_category="Forex", status="open")
    db.add(idea4)
    db.flush()
    ex4 = Execution(
        idea_id=idea4.id,
        account_id=acc.id,
        direction="Long",
        entry_date=date(2026, 10, 25),
        exit_date=None,
        actual_risk_pct=1.0,
        realized_r=None,
        result="Open"
    )
    db.add(ex4)
    db.flush()
    rec4 = ImportRecord(batch_id=batch.id, row_index=3, raw_data="{}", status="imported", created_execution_id=ex4.id)
    db.add(rec4)

    db.commit()

    # Dry run test
    res_dry = run_backfill(db, dry_run=True)
    assert res_dry["backfilled_count"] == 1
    assert res_dry["already_valid_imported_count"] == 1
    assert res_dry["skipped_native_count"] == 1
    assert res_dry["skipped_open_count"] == 1

    # Verify no mutation during dry run
    ex1_check = db.query(Execution).filter(Execution.id == ex1.id).first()
    assert ex1_check.exit_date is None
    assert ex1_check.exit_date_source is None

    # Real run
    res_real = run_backfill(db, dry_run=False)
    assert res_real["backfilled_count"] == 1

    # Invariants after backfill:
    # 1. ex1 (imported closed with null exit) is backfilled to entry_date
    ex1_post = db.query(Execution).filter(Execution.id == ex1.id).first()
    assert ex1_post.exit_date == date(2026, 8, 15)
    assert ex1_post.exit_date_source == "inferred_import_same_day"

    # 2. ex2 (imported closed with existing exit) has confirmed source
    ex2_post = db.query(Execution).filter(Execution.id == ex2.id).first()
    assert ex2_post.exit_date == date(2026, 8, 17)
    assert ex2_post.exit_date_source == "confirmed"

    # 3. ex3 (native closed with null exit) is STRICTLY untouched
    ex3_post = db.query(Execution).filter(Execution.id == ex3.id).first()
    assert ex3_post.exit_date is None
    assert ex3_post.exit_date_source is None

    # 4. ex4 (open execution) is untouched
    ex4_post = db.query(Execution).filter(Execution.id == ex4.id).first()
    assert ex4_post.exit_date is None

    # Delayed review eligibility safeguard:
    # ex1 (inferred) must NOT be eligible for 168h review
    elig1 = check_execution_eligibility(ex1_post)
    assert elig1["is_eligible"] is False
    assert elig1["status"] == "unresolved"

    # Analytics resolution:
    # Inferred trade should count towards historical fallback
    ov = get_analytics_overview(db, trade_source="all")
    assert ov["sample_info"]["with_fallback_date"] == 1
    assert ov["sample_info"]["with_actual_exit_date"] == 1
    assert ov["sample_info"]["excluded_no_date"] == 1  # ex3 (native with no exit)

    # Idempotency test:
    res_idem = run_backfill(db, dry_run=False)
    assert res_idem["backfilled_count"] == 0
