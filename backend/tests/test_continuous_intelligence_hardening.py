import os
import json
import zipfile
import shutil
import pytest
from datetime import date
from pathlib import Path
from unittest.mock import MagicMock, patch
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from fastapi import HTTPException

from backend.database import Base
from backend.models.trade import TradingIdea, Execution, DescriptionBlock, DelayedReview, Attachment, BlockAttachment
from backend.models.catalogs import Strategy, SetupFactor
from backend.models.account import Account
from backend.services.continuous_intelligence_service import (
    compute_idea_fingerprint,
    get_batch_analysis_queue,
    compute_rolling_trends,
    run_batch_analysis,
    load_continuous_data,
    save_continuous_data,
    StorageCorruptionError,
    _get_default_state
)
from backend.services.backup_service import (
    create_comprehensive_backup,
    preview_restore,
    execute_restore
)
from backend.services.ai_secrets import set_test_mode
from backend.services.ai_connections_service import create_connection
from backend.ai.adapter import ai_adapter

@pytest.fixture
def hardening_env(tmp_path):
    # Setup isolated environment
    db_file = tmp_path / "hardening.db"
    json_file = tmp_path / "continuous_intelligence.json"
    backups_dir = tmp_path / "backups"
    attachments_dir = tmp_path / "attachments"
    backups_dir.mkdir(parents=True, exist_ok=True)
    attachments_dir.mkdir(parents=True, exist_ok=True)

    os.environ["CONTINUOUS_AI_FILE"] = str(json_file)
    os.environ["DATA_DIR"] = str(tmp_path)
    os.environ["APP_ENV"] = "test"
    set_test_mode(True)
    create_connection(name="Hardening Mock Provider", provider="mock", model="mock-model", is_active=True)

    engine = create_engine(f"sqlite:///{db_file}")
    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = SessionLocal()

    # Seed Account & Strategy
    acc = Account(id=1, name="Safety Acc", provider="FTMO", account_type="Funded", initial_balance=50000.0, is_active=True)
    db.add(acc)
    strat = Strategy(id=1, name="Hardened Strategy", rules_notes="Exit at BE if price hits 1R then reverses.", is_active=True)
    db.add(strat)
    db.commit()

    try:
        yield {"db": db, "engine": engine, "tmp_path": tmp_path, "json_file": json_file, "db_file": db_file, "backups_dir": backups_dir}
    finally:
        db.close()
        engine.dispose()

def test_gemini_503_no_mock_fallback_in_prod(hardening_env):
    """
    CI-01: In production mode, if the AI provider raises 503 or 429,
    it MUST raise HTTPException, MUST NOT fall back to mock, and MUST NOT save fingerprints.
    """
    db = hardening_env["db"]

    # Seed 1 idea
    idea = TradingIdea(
        id=101, client_id="ci01-idea", instrument="EURUSD", instrument_category="Forex", status="closed", strategy_id=1
    )
    ex = Execution(
        id=201, idea_id=101, account_id=1, direction="Long",
        entry_date=date(2026, 10, 1), actual_risk_pct=1.0,
        result="Win", realized_r=1.5, discipline_management="followed"
    )
    idea.executions = [ex]
    db.add_all([idea, ex])
    db.commit()

    # Patch ai_adapter to simulate production provider error
    with patch.object(ai_adapter, "_get_active_config", return_value={"provider": "gemini", "model": "gemini-2.0-flash", "api_key": "test_key", "is_active": True}):
        with patch.object(ai_adapter, "execute_chat_completion", side_effect=Exception("HTTP 503 Service Unavailable")):
            # Simulate production mode (not mock, not test)
            with patch("backend.services.continuous_intelligence_service.is_test_environment", return_value=False):
                with pytest.raises(HTTPException) as exc_info:
                    run_batch_analysis(db, batch_size=5)

                assert exc_info.value.status_code == 503
                assert "503" in str(exc_info.value.detail) or "Service Unavailable" in str(exc_info.value.detail)

    # Verify that the trade was NOT marked as analyzed in fingerprints!
    queue = get_batch_analysis_queue(db)
    assert queue["pending_count"] == 1
    item = next(q for q in queue["queue"] if q["idea_id"] == 101)
    assert item["status"] == "NEW"

    # Verify run record was logged as failed
    stored = load_continuous_data()
    assert len(stored["runs"]) == 1
    assert stored["runs"][0]["status"] == "failed"

def test_corrupted_locked_json_fails_closed(hardening_env):
    """
    CI-03: If continuous_intelligence.json is corrupted and has no valid .bak,
    it must fail closed (raise StorageCorruptionError) rather than returning default empty profile.
    """
    json_file = hardening_env["json_file"]
    # Write invalid JSON content
    with open(json_file, "w", encoding="utf-8") as f:
        f.write("{ invalid json corrupted ")

    with pytest.raises(StorageCorruptionError):
        load_continuous_data()

def test_durable_backup_recovery(hardening_env):
    """
    CI-03: If main JSON is corrupted but .bak is valid, load_continuous_data recovers from .bak.
    """
    json_file = hardening_env["json_file"]
    bak_file = json_file.with_suffix(".bak")

    valid_data = _get_default_state()
    valid_data["profile"]["summary"] = "Valid state from previous write"
    valid_data["profile"]["total_trades_analyzed"] = 42

    with open(bak_file, "w", encoding="utf-8") as bf:
        json.dump(valid_data, bf)

    # Corrupt main file
    with open(json_file, "w", encoding="utf-8") as f:
        f.write("{ corrupted content")

    loaded = load_continuous_data()
    assert loaded["profile"]["total_trades_analyzed"] == 42
    assert loaded["profile"]["summary"] == "Valid state from previous write"

def test_attachment_replacement_changes_fingerprint(hardening_env):
    """
    CI-05: Modifying an attachment's SHA-256 hash or replacing the file
    MUST change the fingerprint even if block text and attachment count are identical.
    """
    db = hardening_env["db"]

    idea = TradingIdea(
        id=202, client_id="att-test-idea", instrument="GBPUSD", instrument_category="Forex", status="closed", strategy_id=1
    )
    block = DescriptionBlock(id=301, idea_id=202, section="analysis", content="Pre-trade analysis", order_index=0)
    att1 = Attachment(id=401, file_hash="hash_aaa111", original_filename="chart1.png", relative_path="charts/c1.png", mime_type="image/png", file_size=1234)
    ba1 = BlockAttachment(id=501, block_id=301, attachment_id=401, order_index=0)
    ba1.attachment = att1
    block.block_attachments = [ba1]
    idea.description_blocks = [block]
    db.add_all([idea, block, att1, ba1])
    db.commit()

    fp1 = compute_idea_fingerprint(idea)

    # Replace attachment with another one having different hash (same count = 1)
    att2 = Attachment(id=402, file_hash="hash_bbb222_different", original_filename="chart2.png", relative_path="charts/c2.png", mime_type="image/png", file_size=5678)
    ba1.attachment = att2
    ba1.attachment_id = 402

    fp2 = compute_idea_fingerprint(idea)

    assert fp1 != fp2, "Fingerprint MUST change when attachment hash changes!"

def test_compliant_be_does_not_generate_behavioral_error(hardening_env):
    """
    CI-02: A Break-even trade with discipline_management == 'followed' is plan-compliant.
    It MUST NOT generate a recurring error for premature BE, and premature_be_rate must be 0.0.
    """
    db = hardening_env["db"]

    idea = TradingIdea(
        id=303, client_id="compliant-be-idea", instrument="EURUSD", instrument_category="Forex", status="closed", strategy_id=1
    )
    ex = Execution(
        id=601, idea_id=303, account_id=1, direction="Long",
        entry_date=date(2026, 10, 2), actual_risk_pct=1.0,
        result="BE", realized_r=0.0, exit_reason="Break-even Stop",
        discipline_entry="followed", discipline_management="followed", discipline_exit="followed"
    )
    idea.executions = [ex]
    db.add_all([idea, ex])
    db.commit()

    trends = compute_rolling_trends(db)
    r10 = trends["rolling_10"]
    assert r10["count"] == 1
    assert r10["be_rate"] == 100.0
    assert r10["plan_compliant_be_rate"] == 100.0
    assert r10["premature_be_rate"] == 0.0

    # Run batch analysis
    res = run_batch_analysis(db, batch_size=5)
    assert res["status"] == "completed"

    stored = load_continuous_data()
    recurring_titles = [e["title"] for e in stored["profile"]["recurring_errors"]]
    # Must NOT have Premature SL shift error
    assert "Зміщення Stop Loss у BE до досягнення 1R" not in recurring_titles
    # Positive changes should acknowledge compliant BE
    positive_str = " ".join(stored["profile"]["positive_changes"])
    assert "безубиток" in positive_str or "плановий" in positive_str

def test_backup_restore_with_ai_profile(hardening_env, monkeypatch):
    """
    CI-04: Comprehensive backup must bundle continuous_intelligence.json with SHA-256.
    Restore must verify integrity and restore the profile.
    """
    db_file = hardening_env["db_file"]
    tmp_path = hardening_env["tmp_path"]
    backups_dir = hardening_env["backups_dir"]
    json_file = hardening_env["json_file"]

    # Close open session and dispose engine so SQLite WAL is not locked during restore
    hardening_env["db"].close()
    hardening_env["engine"].dispose()

    # Ensure settings point to test dirs
    from backend.config import settings
    monkeypatch.setattr(settings, "BACKUPS_DIR", backups_dir)
    monkeypatch.setattr(settings, "DATA_DIR", tmp_path)
    monkeypatch.setattr(settings, "DB_PATH", str(db_file))

    # Save a known state in continuous_intelligence.json
    ci_data = _get_default_state()
    ci_data["profile"]["total_trades_analyzed"] = 99
    ci_data["profile"]["summary"] = "Hardened profile for backup test"
    with open(json_file, "w", encoding="utf-8") as f:
        json.dump(ci_data, f, indent=2)

    # 1. Create backup
    backup_meta = create_comprehensive_backup(db_source=db_file, include_attachments=False, note="CI-04 Backup Test")
    archive_path = Path(backup_meta["archive_path"])
    assert archive_path.exists()

    # Verify ZIP contains ai/continuous_intelligence.json and manifest
    with zipfile.ZipFile(archive_path, "r") as zf:
        namelist = zf.namelist()
        assert "ai/continuous_intelligence.json" in namelist
        assert "manifest.json" in namelist
        manifest = json.loads(zf.read("manifest.json").decode("utf-8"))
        assert manifest["has_ai_profile"] is True
        assert "ai/continuous_intelligence.json" in manifest["files"]

    # 2. Preview restore
    preview = preview_restore(archive_path.name, target_db=db_file)
    assert preview["is_valid"] is True
    assert preview["has_ai_profile"] is True
    assert preview["ai_profile_stats"]["total_trades_analyzed"] == 99

    # 3. Simulate profile mutation or deletion before restore
    with open(json_file, "w", encoding="utf-8") as f:
        json.dump({"version": 1, "profile": {"total_trades_analyzed": 0, "summary": "mutated"}, "runs": [], "trade_fingerprints": {}, "deep_dive_cache": {}}, f)

    # 4. Execute restore
    restore_res = execute_restore(archive_path.name, target_db=db_file, allow_production_override=True)
    assert restore_res["status"] == "success"
    assert restore_res["ai_profile_action"] == "restored"

    # Verify profile on disk is restored to 99 trades!
    restored_ci = load_continuous_data()
    assert restored_ci["profile"]["total_trades_analyzed"] == 99
    assert restored_ci["profile"]["summary"] == "Hardened profile for backup test"

def test_restore_legacy_backup_without_profile_isolates_stale(hardening_env, monkeypatch):
    """
    CI-04: Restoring a legacy archive that has NO AI profile must safely isolate
    the existing continuous_intelligence.json to avoid desynchronization with the restored DB.
    """
    db_file = hardening_env["db_file"]
    tmp_path = hardening_env["tmp_path"]
    backups_dir = hardening_env["backups_dir"]
    json_file = hardening_env["json_file"]

    from backend.config import settings
    monkeypatch.setattr(settings, "BACKUPS_DIR", backups_dir)
    monkeypatch.setattr(settings, "DATA_DIR", tmp_path)
    monkeypatch.setattr(settings, "DB_PATH", str(db_file))

    # Close open session and dispose engine so SQLite WAL is not locked during restore
    hardening_env["db"].close()
    hardening_env["engine"].dispose()

    # Create a legacy zip backup manually without ai/continuous_intelligence.json
    legacy_zip = backups_dir / "legacy_backup.zip"
    with zipfile.ZipFile(legacy_zip, "w") as zf:
        zf.write(db_file, arcname="database/trading_v2.db")
        manifest = {
            "format_version": "2.0",
            "alembic_revision": None,
            "database_stats": {},
            "has_ai_profile": False,
            "files": {
                "database/trading_v2.db": {
                    "sha256": "dummy"
                }
            }
        }
        # compute actual sha
        import hashlib
        with open(db_file, "rb") as db_f:
            manifest["files"]["database/trading_v2.db"]["sha256"] = hashlib.sha256(db_f.read()).hexdigest()
        zf.writestr("manifest.json", json.dumps(manifest))

    # Set up active profile before restore
    active_ci = _get_default_state()
    active_ci["profile"]["total_trades_analyzed"] = 55
    with open(json_file, "w", encoding="utf-8") as f:
        json.dump(active_ci, f, indent=2)

    # Preview should show has_ai_profile = False
    preview = preview_restore(legacy_zip.name, target_db=db_file)
    assert preview["has_ai_profile"] is False

    # Execute restore of legacy backup
    res = execute_restore(legacy_zip.name, target_db=db_file, allow_production_override=True)
    assert res["status"] == "success"
    assert res["ai_profile_action"] == "stale_isolated"

    # Verify that existing profile was archived/isolated and not left active as-is
    stale_files = list(tmp_path.glob("continuous_intelligence_stale_*.json"))
    assert len(stale_files) == 1
    with open(stale_files[0], "r", encoding="utf-8") as sf:
        stale_data = json.load(sf)
        assert stale_data["profile"]["total_trades_analyzed"] == 55
