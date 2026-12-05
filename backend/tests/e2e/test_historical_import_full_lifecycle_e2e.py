import os
import sys
import time
import shutil
import subprocess
import tempfile
from datetime import date
from pathlib import Path
import httpx
import pytest

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from backend.models.account import Account
from backend.models.catalogs import Instrument, Strategy
from backend.models.trade import TradingIdea, Execution, DescriptionBlock, BlockAttachment, Attachment
from backend.models.import_batch import ImportBatch, ImportRecord
from backend.services.import_parser import parse_uploaded_file
from backend.services.import_service import (
    suggest_schema_mapping,
    run_dry_run_validation,
    commit_import_batch,
    rollback_import_batch,
)


def test_full_lifecycle_scenarios_a_to_e(isolated_env):
    """
    Complete Lifecycle Test on Isolated Environment:
    Scenario A: Import 97 trades to existing accounts (81 -> FundingPips Acc-6, 16 -> Key Funding)
    Scenario B: Journal & Trade Detail integrity
    Scenario C: Analytics separation
    Scenario D: Full Rollback returning exactly to 3 + 4 initial trades
    Scenario E: Repeat import after rollback with zero false duplicates
    """
    db = isolated_env["SessionLocal"]()

    # 1. Seed the 2 existing accounts
    acc_fp = Account(id=1, name="FundingPips Acc-6", provider="FundingPips", account_type="Prop Funded", initial_balance=10000.0, currency="USD", default_risk_pct=1.0, is_active=True)
    acc_kf = Account(id=2, name="Key Funding", provider="KeyFunding", account_type="Prop Funded", initial_balance=5000.0, currency="USD", default_risk_pct=1.0, is_active=True)
    db.add_all([acc_fp, acc_kf])
    db.commit()

    # Seed 3 initial trades on FundingPips Acc-6, and 4 on Key Funding
    import uuid
    for i in range(1, 4):
        ti = TradingIdea(client_id=str(uuid.uuid4()), instrument="EURUSD", instrument_category="Forex", title=f"FP Initial Trade {i}", status="closed")
        db.add(ti)
        db.flush()
        ex = Execution(idea_id=ti.id, account_id=acc_fp.id, direction="Long", entry_date=date(2026, 10, i), actual_risk_pct=1.0, realized_r=1.0, pnl_amount=100.0, result="Win")
        db.add(ex)

    for i in range(1, 5):
        ti = TradingIdea(client_id=str(uuid.uuid4()), instrument="BTCUSDT", instrument_category="Crypto", title=f"KF Initial Trade {i}", status="closed")
        db.add(ti)
        db.flush()
        ex = Execution(idea_id=ti.id, account_id=acc_kf.id, direction="Short", entry_date=date(2026, 10, i), actual_risk_pct=1.0, realized_r=0.0, pnl_amount=0.0, result="BE")
        db.add(ex)

    db.commit()

    assert db.query(Account).count() == 2
    assert db.query(Execution).filter(Execution.account_id == acc_fp.id).count() == 3
    assert db.query(Execution).filter(Execution.account_id == acc_kf.id).count() == 4
    assert db.query(Execution).count() == 7

    # Load revised archive
    revised_zip = Path(os.getenv("TEST_IMPORT_ARCHIVE_PATH", ""))
    if not revised_zip.exists():
        pytest.skip(f"Archive not found at {revised_zip}")

    with open(revised_zip, "rb") as f:
        file_bytes = f.read()

    token, fmt, cols, records, img_cnt, warns = parse_uploaded_file(file_bytes, revised_zip.name)
    assert len(records) == 97
    assert img_cnt == 273

    sugg = suggest_schema_mapping(columns=cols, sample_rows=records[:5], use_ai=False)
    mapping = sugg.mapping

    # --- SCENARIO A: IMPORT ---
    dry = run_dry_run_validation(db, token, mapping)
    s = dry.summary
    assert s.total_rows == 97
    assert s.valid_rows == 94
    assert s.warning_rows == 3
    assert s.duplicate_rows == 0
    assert s.error_rows == 0
    assert s.total_pnl == 742.5
    assert s.avg_r == 0.12
    assert s.total_attachments_mapped == 267
    assert s.attachments_need_review == 6

    # Verify account candidate matching in breakdown
    assert "FundingPips Acc-6" in s.account_breakdown
    assert s.account_breakdown["FundingPips Acc-6"]["count"] == 81
    assert s.account_breakdown["FundingPips Acc-6"]["target_account_id"] == acc_fp.id

    assert "Key Funding" in s.account_breakdown
    assert s.account_breakdown["Key Funding"]["count"] == 16
    assert s.account_breakdown["Key Funding"]["target_account_id"] == acc_kf.id

    # Commit with explicit account mapping
    acc_mapping = {
        "FundingPips Acc-6": acc_fp.id,
        "Key Funding": acc_kf.id,
    }
    commit_res = commit_import_batch(db, token, mapping, batch_name="Scenario A Batch", account_mapping=acc_mapping)
    assert commit_res.imported_executions == 97
    batch_id = commit_res.batch_id

    # Verify accounts count and trade distribution
    assert db.query(Account).count() == 2, "NO new accounts must be created!"
    fp_exec_count = db.query(Execution).filter(Execution.account_id == acc_fp.id).count()
    kf_exec_count = db.query(Execution).filter(Execution.account_id == acc_kf.id).count()
    assert fp_exec_count == 3 + 81  # 84
    assert kf_exec_count == 4 + 16  # 20
    assert db.query(Execution).count() == 104

    # --- SCENARIO B: JOURNAL INTEGRITY ---
    imported_execs = db.query(Execution).filter(Execution.id > 7).all()
    assert len(imported_execs) == 97
    for ie in imported_execs:
        assert ie.idea is not None
        assert ie.account_id in (acc_fp.id, acc_kf.id)

    # --- SCENARIO C: ANALYTICS INDEPENDENCE ---
    # FundingPips executions PnL sum
    fp_new_pnl = sum(e.pnl_amount for e in db.query(Execution).filter(Execution.account_id == acc_fp.id, Execution.id > 7).all() if e.pnl_amount)
    assert round(fp_new_pnl, 2) == 132.50

    kf_new_pnl = sum(e.pnl_amount for e in db.query(Execution).filter(Execution.account_id == acc_kf.id, Execution.id > 7).all() if e.pnl_amount)
    assert round(kf_new_pnl, 2) == 610.00

    # --- SCENARIO D: ROLLBACK ---
    rb_res = rollback_import_batch(db, batch_id)
    assert rb_res.rolled_back_executions == 97
    assert rb_res.skipped_modified_executions == 0

    # Verify exactly initial 3 + 4 executions remain
    assert db.query(Execution).count() == 7
    assert db.query(Execution).filter(Execution.account_id == acc_fp.id).count() == 3
    assert db.query(Execution).filter(Execution.account_id == acc_kf.id).count() == 4
    remaining_ids = {e.id for e in db.query(Execution).all()}
    assert remaining_ids == {1, 2, 3, 4, 5, 6, 7}

    # --- SCENARIO E: REPEAT IMPORT AFTER ROLLBACK ---
    token_rep, _, _, _, _, _ = parse_uploaded_file(file_bytes, "repeat_test.zip")
    dry_rep = run_dry_run_validation(db, token_rep, mapping, account_mapping=acc_mapping)
    assert dry_rep.summary.total_rows == 97
    assert dry_rep.summary.valid_rows == 94
    assert dry_rep.summary.warning_rows == 3
    assert dry_rep.summary.duplicate_rows == 0, "Zero false duplicates after rollback!"
    assert dry_rep.summary.error_rows == 0

    commit_rep = commit_import_batch(db, token_rep, mapping, batch_name="Repeat Batch", account_mapping=acc_mapping)
    assert commit_rep.imported_executions == 97

    # Verify final state: exactly 84 and 20!
    assert db.query(Execution).filter(Execution.account_id == acc_fp.id).count() == 84
    assert db.query(Execution).filter(Execution.account_id == acc_kf.id).count() == 20
    assert db.query(Account).count() == 2
    print("ALL SCENARIOS A, B, C, D, E PASSED WITH FLYING COLORS!")
