import io
import json
import zipfile
from datetime import datetime, date
from pathlib import Path
import pytest
from starlette.testclient import TestClient

from backend.models.account import Account
from backend.models.catalogs import Instrument, Strategy
from backend.models.trade import TradingIdea, Execution, DescriptionBlock, BlockAttachment, Attachment, DelayedReview
from backend.models.import_batch import ImportBatch, ImportRecord
from backend.services.import_parser import parse_uploaded_file
from backend.services.import_service import (
    run_dry_run_validation,
    commit_import_batch,
    rollback_import_batch,
    suggest_schema_mapping,
    find_best_account_candidate,
)


def _create_minimal_png() -> bytes:
    return (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15c4"
        b"\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
    )


def _generate_csv(num_rows: int, account_name: str = "FundingPips 6") -> str:
    lines = ["source_row_id,Date,Time,Symbol,Side,Price,ExitPrice,R,Result,Profit,account_name"]
    for i in range(1, num_rows + 1):
        day = (i % 28) + 1
        d_str = f"2026-08-{day:02d}"
        t_str = f"{(i % 12) + 8:02d}:{(i % 60):02d}:00"
        lines.append(f"row-{i:04d},{d_str},{t_str},EURUSD,Buy,1.0800,1.0850,1.5,Win,150.0,{account_name}")
    return "\n".join(lines)


def test_account_candidate_matching(isolated_env):
    """Verifies that find_best_account_candidate properly matches fuzzy/normalized account variants."""
    db = isolated_env["SessionLocal"]()

    acc1 = Account(name="FundingPips Acc-6", provider="FundingPips", account_type="Prop Funded", initial_balance=10000.0, currency="USD", default_risk_pct=1.0, is_active=True)
    acc2 = Account(name="Key Funding", provider="KeyFunding", account_type="Prop Funded", initial_balance=5000.0, currency="USD", default_risk_pct=1.0, is_active=True)
    db.add_all([acc1, acc2])
    db.commit()

    # Match FundingPips 6 -> FundingPips Acc-6
    cand1 = find_best_account_candidate(db, "FundingPips 6")
    assert cand1 is not None
    assert cand1.id == acc1.id
    assert cand1.name == "FundingPips Acc-6"

    # Match KeyFunding -> Key Funding
    cand2 = find_best_account_candidate(db, "KeyFunding")
    assert cand2 is not None
    assert cand2.id == acc2.id
    assert cand2.name == "Key Funding"

    # Ensure different numbers do NOT match
    cand_diff = find_best_account_candidate(db, "FundingPips 7")
    assert cand_diff is None or cand_diff.id != acc1.id


def test_rollback_batches_5_50_51_97(isolated_env):
    """Verifies that rollback works completely for batches of 5, 50, 51, and 97 records without arbitrary time limits."""
    db = isolated_env["SessionLocal"]()

    acc = Account(name="Personal Live", provider="Personal", account_type="Personal Live", initial_balance=10000.0, currency="USD", default_risk_pct=1.0, is_active=True)
    db.add(acc)
    db.commit()

    mapping = {
        "entry_date": "Date",
        "entry_time": "Time",
        "symbol": "Symbol",
        "direction": "Side",
        "entry_price": "Price",
        "exit_price": "ExitPrice",
        "realized_r": "R",
        "result": "Result",
        "pnl": "Profit",
        "account_name": "account_name",
    }

    for count in [5, 50, 51, 97]:
        csv_data = _generate_csv(count, "Personal Live")
        token, _, _, _, _, _ = parse_uploaded_file(csv_data.encode("utf-8"), f"test_{count}.csv")
        commit_res = commit_import_batch(db, token, mapping, batch_name=f"Batch {count}", default_account_id=acc.id)
        assert commit_res.imported_executions == count

        assert db.query(Execution).count() == count

        # Rollback batch
        rb_res = rollback_import_batch(db, commit_res.batch_id)
        assert rb_res.rolled_back_executions == count
        assert rb_res.skipped_modified_executions == 0
        assert db.query(Execution).count() == 0
        assert db.query(TradingIdea).count() == 0

        # Rollback again must be idempotent and raise cleanly
        with pytest.raises(Exception):
            rollback_import_batch(db, commit_res.batch_id)


def test_repeat_import_after_rollback_has_zero_false_duplicates(isolated_env):
    """Verifies that after rolling back a batch, re-importing the same archive does NOT trigger false duplicate errors."""
    db = isolated_env["SessionLocal"]()

    acc = Account(name="FundingPips Acc-6", provider="FundingPips", account_type="Prop Funded", initial_balance=10000.0, currency="USD", default_risk_pct=1.0, is_active=True)
    db.add(acc)
    db.commit()

    csv_data = _generate_csv(20, "FundingPips Acc-6")
    mapping = {
        "entry_date": "Date",
        "entry_time": "Time",
        "symbol": "Symbol",
        "direction": "Side",
        "entry_price": "Price",
        "exit_price": "ExitPrice",
        "realized_r": "R",
        "result": "Result",
        "pnl": "Profit",
        "account_name": "account_name",
    }

    # 1. First Import
    token1, _, _, _, _, _ = parse_uploaded_file(csv_data.encode("utf-8"), "batch1.csv")
    c1 = commit_import_batch(db, token1, mapping, batch_name="Batch 1", default_account_id=acc.id)
    assert c1.imported_executions == 20

    # 2. Rollback Batch 1
    rb = rollback_import_batch(db, c1.batch_id)
    assert rb.rolled_back_executions == 20
    assert db.query(Execution).count() == 0

    # 3. Dry Run with the EXACT SAME CSV again
    token2, _, _, _, _, _ = parse_uploaded_file(csv_data.encode("utf-8"), "batch2.csv")
    dry = run_dry_run_validation(db, token2, mapping, default_account_id=acc.id)
    assert dry.summary.total_rows == 20
    assert dry.summary.valid_rows == 20
    assert dry.summary.duplicate_rows == 0
    assert dry.summary.error_rows == 0

    # 4. Commit second batch succeeds
    c2 = commit_import_batch(db, token2, mapping, batch_name="Batch 2", default_account_id=acc.id)
    assert c2.imported_executions == 20
    assert db.query(Execution).count() == 20


def test_account_mapping_priority_over_csv_name(isolated_env):
    """Verifies that account_mapping parameter explicitly routes trades to the target account without creating new accounts."""
    db = isolated_env["SessionLocal"]()

    acc_target = Account(name="FundingPips Acc-6", provider="FundingPips", account_type="Prop Funded", initial_balance=10000.0, currency="USD", default_risk_pct=1.0, is_active=True)
    db.add(acc_target)
    db.commit()

    # CSV has legacy name "FundingPips 6"
    csv_data = _generate_csv(10, "FundingPips 6")
    mapping = {
        "entry_date": "Date",
        "entry_time": "Time",
        "symbol": "Symbol",
        "direction": "Side",
        "entry_price": "Price",
        "exit_price": "ExitPrice",
        "realized_r": "R",
        "result": "Result",
        "pnl": "Profit",
        "account_name": "account_name",
    }

    token, _, _, _, _, _ = parse_uploaded_file(csv_data.encode("utf-8"), "acc_map_test.csv")

    # Pass explicit account mapping: "FundingPips 6" -> acc_target.id
    acc_map = {"FundingPips 6": acc_target.id}
    dry = run_dry_run_validation(db, token, mapping, account_mapping=acc_map)
    assert dry.summary.total_rows == 10
    assert dry.summary.account_breakdown["FundingPips 6"]["target_account_id"] == acc_target.id
    assert dry.summary.account_breakdown["FundingPips 6"]["target_account_name"] == "FundingPips Acc-6"

    # Commit with account mapping
    commit_res = commit_import_batch(db, token, mapping, batch_name="Mapped Batch", account_mapping=acc_map)
    assert commit_res.imported_executions == 10

    # Assert NO new accounts were created!
    assert db.query(Account).count() == 1
    assert db.query(Execution).filter(Execution.account_id == acc_target.id).count() == 10
