import os
import sys
import sqlite3
import datetime
from pathlib import Path

# Ensure backend modules can be imported
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from backend.config import BASE_DIR, PROD_DB_PATH, extract_sqlite_path, is_production_database
import alembic.config
from alembic import command


def run_controlled_b4_2_migration():
    print("=" * 60)
    print("Trading Intelligence V2 — B4.2 Production Migration Runner")
    print("=" * 60)

    # 1. Target database identification
    target_path = PROD_DB_PATH.resolve()
    print(f"\n[1] Target database: {target_path}")
    assert target_path.exists(), f"Target database does not exist at {target_path}"
    assert is_production_database(target_path), f"Resolved path {target_path} is not recognized as production!"

    # 2. Pre-migration state check (Read-Only)
    print("\n[2] Pre-migration check (Read-Only):")
    ro_conn = sqlite3.connect(f"file:{target_path.as_posix()}?mode=ro", uri=True)
    cur = ro_conn.cursor()

    cur.execute("SELECT version_num FROM alembic_version;")
    initial_version = cur.fetchone()[0]
    print(f"  Current Alembic revision: {initial_version}")
    assert initial_version == "b1_exit_reason_001", (
        f"Unexpected Alembic revision: expected 'b1_exit_reason_001', got '{initial_version}'"
    )

    cur.execute("SELECT name FROM sqlite_master WHERE type='table';")
    initial_tables = sorted([r[0] for r in cur.fetchall()])
    print(f"  Existing tables ({len(initial_tables)}): {initial_tables}")
    b4_tables = {"challenge_rule_versions", "rule_source_references", "account_challenge_profiles"}
    existing_b4 = b4_tables.intersection(initial_tables)
    assert not existing_b4, f"B4.2 tables already exist in production: {existing_b4}"

    # Dump all pre-existing rows for zero-data-loss verification
    baseline_records = {}
    for tbl in initial_tables:
        if tbl == "alembic_version":
            continue
        cur.execute(f"SELECT * FROM \"{tbl}\"")
        baseline_records[tbl] = cur.fetchall()
        print(f"  Pre-migration baseline: {tbl} has {len(baseline_records[tbl])} rows")

    ro_conn.close()

    # 3. Create SQLite Online Backup
    timestamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_path = (BASE_DIR / "data" / "backups" / f"trading_v2_backup_pre_b4_2_{timestamp}.db").resolve()
    backup_path.parent.mkdir(parents=True, exist_ok=True)
    print(f"\n[3] Creating SQLite Online Backup: {backup_path}")

    src_conn = sqlite3.connect(f"file:{target_path.as_posix()}?mode=ro", uri=True)
    dst_conn = sqlite3.connect(str(backup_path))
    try:
        src_conn.backup(dst_conn)
    finally:
        dst_conn.close()
        src_conn.close()

    assert backup_path.exists(), "Backup file was not created!"
    backup_size = backup_path.stat().st_size
    print(f"  Backup created successfully (size: {backup_size} bytes)")

    # 4. Verify integrity of backup
    print("\n[4] Verifying backup integrity:")
    b_conn = sqlite3.connect(f"file:{backup_path.as_posix()}?mode=ro", uri=True)
    b_cur = b_conn.cursor()
    b_integ = b_cur.execute("PRAGMA integrity_check;").fetchall()
    b_fk = b_cur.execute("PRAGMA foreign_key_check;").fetchall()
    b_conn.close()
    print(f"  Backup integrity_check: {b_integ}")
    print(f"  Backup foreign_key_check: {b_fk}")
    assert b_integ == [("ok",)], f"Backup integrity check failed: {b_integ}"
    assert b_fk == [], f"Backup foreign key violations: {b_fk}"

    # 5. Execute Migration through protected Alembic mechanism
    print("\n[5] Applying Alembic migration 'b4_challenge_rules_001':")
    cfg = alembic.config.Config("alembic.ini")
    cfg.set_main_option("sqlalchemy.url", f"sqlite:///{target_path.as_posix()}")

    # Strictly scope CONFIRM_PRODUCTION_MIGRATION only to this block
    old_confirm = os.environ.get("CONFIRM_PRODUCTION_MIGRATION")
    os.environ["CONFIRM_PRODUCTION_MIGRATION"] = "1"
    try:
        command.upgrade(cfg, "b4_challenge_rules_001")
        print("  Alembic upgrade command completed successfully.")
    finally:
        if old_confirm is not None:
            os.environ["CONFIRM_PRODUCTION_MIGRATION"] = old_confirm
        else:
            os.environ.pop("CONFIRM_PRODUCTION_MIGRATION", None)

    assert "CONFIRM_PRODUCTION_MIGRATION" not in os.environ, "Authorization flag remained set in environment!"
    print("  Authorization flag CONFIRM_PRODUCTION_MIGRATION cleanly removed.")

    # 6. Post-Migration Verification
    print("\n[6] Post-migration verification:")
    post_conn = sqlite3.connect(str(target_path))
    post_cur = post_conn.cursor()

    # A. Check Alembic revision
    post_cur.execute("SELECT version_num FROM alembic_version;")
    new_version = post_cur.fetchone()[0]
    print(f"  Post-migration Alembic revision: {new_version}")
    assert new_version == "b4_challenge_rules_001", f"Expected 'b4_challenge_rules_001', got '{new_version}'"

    # B. Check tables
    post_cur.execute("SELECT name FROM sqlite_master WHERE type='table';")
    post_tables = sorted([r[0] for r in post_cur.fetchall()])
    print(f"  Total tables ({len(post_tables)}): {post_tables}")
    for tbl in b4_tables:
        assert tbl in post_tables, f"Expected table '{tbl}' not found in production!"
    print(f"  All 3 Challenge Rules tables created: {sorted(b4_tables)}")

    # C. Check PRAGMAs
    integ = post_cur.execute("PRAGMA integrity_check;").fetchall()
    fk = post_cur.execute("PRAGMA foreign_key_check;").fetchall()
    print(f"  PRAGMA integrity_check: {integ}")
    print(f"  PRAGMA foreign_key_check: {fk}")
    assert integ == [("ok",)], f"Integrity check failed: {integ}"
    assert fk == [], f"Foreign key violations detected: {fk}"

    # D. Verify zero data mutation in pre-existing tables
    print("  Verifying pre-existing business records...")
    for tbl, original_rows in baseline_records.items():
        post_cur.execute(f"SELECT * FROM \"{tbl}\"")
        current_rows = post_cur.fetchall()
        assert current_rows == original_rows, (
            f"MUTATION DETECTED in pre-existing table '{tbl}'! "
            f"Original count: {len(original_rows)}, current count: {len(current_rows)}"
        )
        print(f"    Table '{tbl}': {len(current_rows)} rows identical to baseline.")

    # E. Verify new tables are strictly empty (no synthetic records)
    print("  Verifying new tables are strictly empty:")
    for tbl in sorted(b4_tables):
        post_cur.execute(f"SELECT COUNT(*) FROM \"{tbl}\";")
        cnt = post_cur.fetchone()[0]
        print(f"    Table '{tbl}': {cnt} rows")
        assert cnt == 0, f"Table '{tbl}' contains unexpected rows: {cnt}!"

    post_conn.close()

    print("\n" + "=" * 60)
    print("MIGRATION b4_challenge_rules_001 APPLIED AND VERIFIED SUCCESSFULLY")
    print("=" * 60)


if __name__ == "__main__":
    run_controlled_b4_2_migration()
