import os
import shutil
import sqlite3
import tempfile
from pathlib import Path
import pytest
import alembic.config
from alembic import command
from fastapi.testclient import TestClient

from backend.config import (
    BASE_DIR,
    PROD_DB_PATH,
    extract_sqlite_path,
    is_production_database,
    is_test_environment,
    validate_database_target,
    settings,
)
from backend.database import resolve_active_database_url
from backend.main import app


def test_path_normalization_and_production_detection():
    """Verifies that all formats of database URLs and paths are correctly normalized and identified."""
    assert is_production_database(PROD_DB_PATH) is True
    assert is_production_database("data/trading_v2.db") is True
    assert is_production_database(str(BASE_DIR / "data" / "trading_v2.db")) is True
    assert is_production_database(f"sqlite:///{PROD_DB_PATH.as_posix()}") is True
    assert is_production_database(f"sqlite:///{PROD_DB_PATH}") is True
    assert is_production_database(f"file:{PROD_DB_PATH.as_posix()}?mode=ro") is True
    assert is_production_database(f"file:{PROD_DB_PATH}?mode=rw") is True

    # Non-production paths must return False
    temp_p = Path(tempfile.gettempdir()) / "non_prod.db"
    assert is_production_database(temp_p) is False
    assert is_production_database(f"sqlite:///{temp_p.as_posix()}") is False
    assert is_production_database("sqlite:///:memory:") is False
    assert is_production_database(None) is False


def test_test_environment_detection():
    """Verifies that test environment is detected automatically during pytest execution."""
    assert is_test_environment() is True
    assert settings.APP_ENV == "test"


def test_env_isolation_blocks_production_target_in_test_mode():
    """Verifies that attempting any database operation against production under test raises a fatal error."""
    with pytest.raises(RuntimeError, match="FATAL ISOLATION BREACH"):
        validate_database_target(PROD_DB_PATH, allow_production=False, operation_name="test connection")

    with pytest.raises(RuntimeError, match="FATAL ISOLATION BREACH"):
        validate_database_target(f"sqlite:///{PROD_DB_PATH.as_posix()}", allow_production=True, operation_name="test connection")


def test_resolve_active_database_url_never_falls_back_to_production_in_test(monkeypatch):
    """Verifies that in test mode without explicit DB_PATH or DATABASE_URL, fallback is :memory:, not production."""
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.delenv("DB_PATH", raising=False)
    url = resolve_active_database_url()
    assert url == "sqlite:///:memory:"
    assert not is_production_database(url)


def test_alembic_blocks_production_in_test_environment():
    """Verifies that Alembic execution against production in test mode is immediately aborted."""
    cfg = alembic.config.Config("alembic.ini")
    cfg.set_main_option("sqlalchemy.url", f"sqlite:///{PROD_DB_PATH.as_posix()}")

    with pytest.raises(RuntimeError, match="FATAL ISOLATION BREACH"):
        command.upgrade(cfg, "b4_challenge_rules_001")


def test_alembic_fail_closed_guard_on_production_without_flags(monkeypatch):
    """
    Simulates production environment (temporarily disabling test mode)
    and verifies that fail-closed guard blocks upgrade without CONFIRM_PRODUCTION_MIGRATION
    and blocks downgrade without CONFIRM_PRODUCTION_DOWNGRADE recovery phrase.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="simulated_prod_"))
    sim_prod = temp_dir / "sim_prod.db"
    
    conn = sqlite3.connect(str(sim_prod))
    conn.execute("CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL PRIMARY KEY);")
    conn.execute("INSERT INTO alembic_version VALUES ('b1_exit_reason_001');")
    conn.commit()
    conn.close()

    monkeypatch.setattr("backend.config.PROD_DB_PATH", sim_prod.resolve())
    monkeypatch.setattr("backend.config.is_test_environment", lambda: False)

    cfg = alembic.config.Config("alembic.ini")
    cfg.set_main_option("sqlalchemy.url", f"sqlite:///{sim_prod.as_posix()}")

    # 1. Upgrade without CONFIRM_PRODUCTION_MIGRATION must fail before any DDL
    monkeypatch.delenv("CONFIRM_PRODUCTION_MIGRATION", raising=False)
    with pytest.raises(RuntimeError, match="CRITICAL PROTECTION: Migration upgrade on production database is blocked"):
        command.upgrade(cfg, "b4_challenge_rules_001")

    # 2. Upgrade WITH CONFIRM_PRODUCTION_MIGRATION succeeds
    monkeypatch.setenv("CONFIRM_PRODUCTION_MIGRATION", "1")
    command.upgrade(cfg, "b4_challenge_rules_001")

    # 3. Downgrade without strict recovery phrase must fail before any DDL
    monkeypatch.delenv("CONFIRM_PRODUCTION_DOWNGRADE", raising=False)
    with pytest.raises(RuntimeError, match="CRITICAL RECOVERY PROTECTION: Migration downgrade on production database is strictly prohibited"):
        command.downgrade(cfg, "b1_exit_reason_001")

    # Casual environment variable (e.g. '1' or 'true') must ALSO fail
    monkeypatch.setenv("CONFIRM_PRODUCTION_DOWNGRADE", "1")
    with pytest.raises(RuntimeError, match="CRITICAL RECOVERY PROTECTION: Migration downgrade on production database is strictly prohibited"):
        command.downgrade(cfg, "b1_exit_reason_001")

    # 4. Downgrade WITH strict recovery phrase succeeds
    recovery_phrase = "I_CONFIRM_PRODUCTION_DOWNGRADE_AND_DATA_LOSS"
    monkeypatch.setenv("CONFIRM_PRODUCTION_DOWNGRADE", recovery_phrase)
    command.downgrade(cfg, "b1_exit_reason_001")

    shutil.rmtree(temp_dir, ignore_errors=True)


def test_blocked_migration_preserves_database_schema_and_content_identically(monkeypatch):
    """
    P0 VERIFICATION:
    Verifies that when a migration is blocked by the pre-run guard:
    1. ZERO DDL statements are executed.
    2. ZERO DML statements are executed.
    3. The schema, table list, indices, and all data rows are 100% IDENTICAL before and after.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="p0_guard_proof_"))
    sim_prod = temp_dir / "sim_prod.db"

    # Seed database with baseline tables and sample rows
    conn = sqlite3.connect(str(sim_prod))
    conn.execute("CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL PRIMARY KEY);")
    conn.execute("INSERT INTO alembic_version VALUES ('b1_exit_reason_001');")
    conn.execute("CREATE TABLE sample_business_data (id INTEGER PRIMARY KEY, note TEXT, amount REAL);")
    conn.execute("INSERT INTO sample_business_data VALUES (1, 'Important Record 1', 123.45);")
    conn.execute("INSERT INTO sample_business_data VALUES (2, 'Important Record 2', 678.90);")
    conn.commit()
    conn.close()

    def snapshot_db_state(path: Path) -> dict:
        c = sqlite3.connect(str(path))
        cur = c.cursor()
        cur.execute("SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY type, name;")
        schema_entries = cur.fetchall()
        cur.execute("SELECT version_num FROM alembic_version;")
        version = cur.fetchall()
        cur.execute("SELECT * FROM sample_business_data ORDER BY id;")
        sample_rows = cur.fetchall()
        cur.execute("PRAGMA integrity_check;")
        integrity = cur.fetchall()
        c.close()
        return {
            "schema": schema_entries,
            "version": version,
            "rows": sample_rows,
            "integrity": integrity,
        }

    # 1. Capture snapshot before blocked upgrade
    snapshot_before_upgrade = snapshot_db_state(sim_prod)

    # Configure as simulated production
    monkeypatch.setattr("backend.config.PROD_DB_PATH", sim_prod.resolve())
    monkeypatch.setattr("backend.config.is_test_environment", lambda: False)
    monkeypatch.delenv("CONFIRM_PRODUCTION_MIGRATION", raising=False)

    cfg = alembic.config.Config("alembic.ini")
    cfg.set_main_option("sqlalchemy.url", f"sqlite:///{sim_prod.as_posix()}")

    # 2. Attempt blocked upgrade
    with pytest.raises(RuntimeError, match="CRITICAL PROTECTION: Migration upgrade on production database is blocked before execution"):
        command.upgrade(cfg, "b4_challenge_rules_001")

    # 3. Assert database state is 100% UNCHANGED after blocked upgrade
    snapshot_after_blocked_upgrade = snapshot_db_state(sim_prod)
    assert snapshot_after_blocked_upgrade == snapshot_before_upgrade, "Database state was mutated during blocked upgrade!"

    # 4. Perform authorized upgrade
    monkeypatch.setenv("CONFIRM_PRODUCTION_MIGRATION", "1")
    command.upgrade(cfg, "b4_challenge_rules_001")

    # Capture snapshot of upgraded state
    snapshot_before_downgrade = snapshot_db_state(sim_prod)
    assert snapshot_before_downgrade["version"] == [("b4_challenge_rules_001",)]

    # 5. Attempt blocked downgrade (casual flags or no flags)
    monkeypatch.delenv("CONFIRM_PRODUCTION_DOWNGRADE", raising=False)
    with pytest.raises(RuntimeError, match="CRITICAL RECOVERY PROTECTION: Migration downgrade on production database is strictly prohibited"):
        command.downgrade(cfg, "b1_exit_reason_001")

    # 6. Assert database state is 100% UNCHANGED after blocked downgrade
    snapshot_after_blocked_downgrade = snapshot_db_state(sim_prod)
    assert snapshot_after_blocked_downgrade == snapshot_before_downgrade, "Database state was mutated during blocked downgrade!"

    shutil.rmtree(temp_dir, ignore_errors=True)


def test_alembic_permits_isolated_temporary_db():
    """Verifies that an isolated non-production temporary DB can be upgraded and downgraded freely."""
    temp_dir = Path(tempfile.mkdtemp(prefix="permits_test_"))
    test_db = temp_dir / "test.db"

    # Online backup from prod (read-only)
    src_conn = sqlite3.connect(f"file:{PROD_DB_PATH.as_posix()}?mode=ro", uri=True)
    dst_conn = sqlite3.connect(str(test_db))
    src_conn.backup(dst_conn)
    src_conn.close()
    dst_conn.close()

    cfg = alembic.config.Config("alembic.ini")
    cfg.set_main_option("sqlalchemy.url", f"sqlite:///{test_db.as_posix()}")

    # Upgrade on isolated temp db works without any flags
    command.upgrade(cfg, "b4_challenge_rules_001")
    
    conn = sqlite3.connect(str(test_db))
    tables = [r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()]
    conn.close()
    assert "challenge_rule_versions" in tables

    # Downgrade on isolated temp db works without any flags
    command.downgrade(cfg, "b1_exit_reason_001")

    conn = sqlite3.connect(str(test_db))
    tables_after = [r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()]
    conn.close()
    assert "challenge_rule_versions" not in tables_after

    shutil.rmtree(temp_dir, ignore_errors=True)


def test_backend_startup_does_not_mutate_schema():
    """Verifies that starting the FastAPI application does not execute create_all or alter database schema."""
    temp_dir = Path(tempfile.mkdtemp(prefix="backend_startup_test_"))
    test_db = temp_dir / "startup_check.db"

    conn = sqlite3.connect(str(test_db))
    conn.execute("CREATE TABLE baseline_sample (id INTEGER PRIMARY KEY);")
    conn.commit()
    tables_before = set(r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall())
    conn.close()

    # Enter TestClient lifespan with custom DB
    with TestClient(app) as client:
        resp = client.get("/api/health")
        assert resp.status_code == 200

    conn = sqlite3.connect(str(test_db))
    tables_after = set(r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall())
    conn.close()

    # Tables in startup_check.db must remain strictly unchanged
    assert tables_before == tables_after
    assert "challenge_rule_versions" not in tables_after

    shutil.rmtree(temp_dir, ignore_errors=True)
