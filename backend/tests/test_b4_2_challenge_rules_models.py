import os
import shutil
import sqlite3
import tempfile
from datetime import date, datetime, timezone
from pathlib import Path
import pytest
from sqlalchemy import create_engine, select, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.exc import IntegrityError
import alembic.config
from alembic import command

from backend.models import (
    Account,
    ChallengeRuleVersion,
    RuleSourceReference,
    AccountChallengeProfile,
)
from backend.schemas.challenge_rules import (
    RuleParamState,
    RuleParameterValue,
    validate_parameter_dictionary,
)


def create_sqlite_online_backup(src_path: Path, dst_path: Path):
    """Creates a consistent backup using SQLite Online Backup API via read-only source."""
    src_conn = sqlite3.connect(f"file:{src_path.resolve()}?mode=ro", uri=True)
    dst_conn = sqlite3.connect(str(dst_path))
    try:
        src_conn.backup(dst_conn)
    finally:
        dst_conn.close()
        src_conn.close()


def dump_table_counts_and_rows(db_path: Path) -> dict:
    """Dumps all rows from pre-existing business tables for zero-data-loss verification."""
    conn = sqlite3.connect(f"file:{db_path.resolve()}?mode=ro", uri=True)
    cursor = conn.cursor()
    cursor.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';")
    b4_tables = {"challenge_rule_versions", "rule_source_references", "account_challenge_profiles", "alembic_version"}
    tables = [row[0] for row in cursor.fetchall() if row[0] not in b4_tables]
    
    data = {}
    for tbl in sorted(tables):
        cursor.execute(f"SELECT * FROM \"{tbl}\"")
        rows = cursor.fetchall()
        data[tbl] = rows
    conn.close()
    return data


@pytest.fixture
def isolated_db_environment():
    """Provides an isolated backup copy of production SQLite in a temporary folder."""
    temp_dir = Path(tempfile.mkdtemp(prefix="b4_2_test_"))
    prod_db = Path("data/trading_v2.db")
    test_db = temp_dir / "isolated_test.db"

    # 1. Consistent SQLite Online Backup (guaranteed read-only source)
    create_sqlite_online_backup(prod_db, test_db)

    # 2. Dump baseline before migration
    baseline_data = dump_table_counts_and_rows(test_db)

    # 3. Setup Alembic config and environment for isolated database
    old_db_url = os.environ.get("DATABASE_URL")
    old_db_path = os.environ.get("DB_PATH")
    isolated_url = f"sqlite:///{test_db.as_posix()}"
    os.environ["DATABASE_URL"] = isolated_url
    os.environ["DB_PATH"] = str(test_db.resolve())

    cfg = alembic.config.Config("alembic.ini")
    cfg.set_main_option("sqlalchemy.url", isolated_url)

    yield {
        "temp_dir": temp_dir,
        "test_db": test_db,
        "baseline_data": baseline_data,
        "alembic_cfg": cfg,
    }

    # Cleanup and restore environment
    if old_db_url is not None:
        os.environ["DATABASE_URL"] = old_db_url
    else:
        os.environ.pop("DATABASE_URL", None)

    if old_db_path is not None:
        os.environ["DB_PATH"] = old_db_path
    else:
        os.environ.pop("DB_PATH", None)

    shutil.rmtree(temp_dir, ignore_errors=True)


def test_b4_2_migration_and_data_integrity(isolated_db_environment):
    """
    Verifies B4.2 additive migration on isolated SQLite backup:
    1. Clean upgrade to b4_challenge_rules_001.
    2. Structural integrity checks (PRAGMA integrity_check, foreign_key_check).
    3. Non-interference with pre-existing business records.
    4. Downgrade and re-upgrade test.
    """
    env = isolated_db_environment
    test_db = env["test_db"]
    cfg = env["alembic_cfg"]
    # 0. Ensure test_db starts at b4_challenge_rules_001 before verifying B4.2 migrations
    command.downgrade(cfg, "b4_challenge_rules_001")
    baseline = dump_table_counts_and_rows(test_db)

    # 1. Run Alembic Upgrade to B4.2 head
    command.upgrade(cfg, "b4_challenge_rules_001")

    # 2. Verify PRAGMA integrity_check and foreign_key_check
    conn = sqlite3.connect(str(test_db))
    cur = conn.cursor()
    cur.execute("PRAGMA integrity_check;")
    assert cur.fetchall() == [("ok",)], "Integrity check failed after upgrade"
    cur.execute("PRAGMA foreign_key_check;")
    assert cur.fetchall() == [], "Foreign key violations detected after upgrade"

    # Verify tables created
    cur.execute("SELECT name FROM sqlite_master WHERE type='table';")
    tables = {r[0] for r in cur.fetchall()}
    assert "challenge_rule_versions" in tables
    assert "rule_source_references" in tables
    assert "account_challenge_profiles" in tables

    # 3. Verify ALL pre-existing business records are 100% untouched
    for tbl, original_rows in baseline.items():
        cur.execute(f"SELECT * FROM \"{tbl}\"")
        current_rows = cur.fetchall()
        assert current_rows == original_rows, f"Data in pre-existing table '{tbl}' was mutated!"

    conn.close()

    # 4. Test Downgrade back to b1_exit_reason_001
    command.downgrade(cfg, "b1_exit_reason_001")

    conn = sqlite3.connect(str(test_db))
    cur = conn.cursor()
    cur.execute("PRAGMA integrity_check;")
    assert cur.fetchall() == [("ok",)], "Integrity check failed after downgrade"
    cur.execute("SELECT name FROM sqlite_master WHERE type='table';")
    tables_after_downgrade = {r[0] for r in cur.fetchall()}
    assert "challenge_rule_versions" not in tables_after_downgrade
    assert "rule_source_references" not in tables_after_downgrade
    assert "account_challenge_profiles" not in tables_after_downgrade

    # Verify pre-existing data still intact after downgrade
    for tbl, original_rows in baseline.items():
        cur.execute(f"SELECT * FROM \"{tbl}\"")
        current_rows = cur.fetchall()
        assert current_rows == original_rows, f"Data in pre-existing table '{tbl}' mutated during downgrade!"
    conn.close()

    # 5. Re-upgrade cleanly
    command.upgrade(cfg, "b4_challenge_rules_001")


def test_b4_2_model_semantics_and_safety_constraints(isolated_db_environment):
    """
    Verifies:
    - 4-state rule value semantics (known, unlimited, unknown, not_applicable).
    - Validation rejection of invalid parameters.
    - Immutability of published ChallengeRuleVersion.
    - Foreign key RESTRICT protecting in-use RuleVersion from deletion.
    - Unique constraints on rule_version_id and account_id.
    - Custom overrides validation.
    """
    env = isolated_db_environment
    test_db = env["test_db"]
    cfg = env["alembic_cfg"]

    # Upgrade isolated db
    command.upgrade(cfg, "b4_challenge_rules_001")

    engine = create_engine(f"sqlite:///{test_db.as_posix()}", connect_args={"check_same_thread": False})

    @event.listens_for(engine, "connect")
    def enable_fk(dbapi_conn, record):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

    Session = sessionmaker(bind=engine)
    session = Session()

    try:
        # A. Test Pydantic 4-state parameter validation
        # 1. Valid 4-state parameter dictionary
        valid_params = {
            "profit_target_pct": {"state": "known", "numeric_value": 10.0, "unit": "%"},
            "max_trading_days": {"state": "unlimited", "note": "No time limit"},
            "consistency_rule": {"state": "not_applicable", "note": "Not required in Standard"},
            "custom_inactivity_rule": {"state": "unknown", "note": "Unverified clause"},
        }
        validated = validate_parameter_dictionary(valid_params)
        assert validated["profit_target_pct"]["state"] == "known"
        assert validated["profit_target_pct"]["numeric_value"] == 10.0
        assert validated["max_trading_days"]["state"] == "unlimited"
        assert validated["max_trading_days"]["numeric_value"] is None

        # 2. Invalid parameter rejection: "known" without value
        with pytest.raises(ValueError):
            validate_parameter_dictionary({"daily_loss_limit_pct": {"state": "known"}})

        # 3. Invalid parameter rejection: "unlimited" with numeric value
        with pytest.raises(ValueError):
            validate_parameter_dictionary({"daily_loss_limit_pct": {"state": "unlimited", "numeric_value": 5.0}})

        # 4. Invalid parameter key rejection
        with pytest.raises(ValueError):
            validate_parameter_dictionary({"INVALID KEY!": {"state": "unknown"}})

        # B. Create ChallengeRuleVersion in DB
        rule_ver = ChallengeRuleVersion(
            rule_version_id="ftmo:std:p1@v2026.01-r1",
            provider_id="ftmo",
            program_id="std",
            phase_id="p1",
            revision_number=1,
            effective_from=date(2026, 1, 1),
            effective_to=None,
            grandfathering_policy="strictly_grandfathered",
            verification_status="human_verified",
            is_published=False,
            parameters=valid_params,
        )
        session.add(rule_ver)
        session.commit()

        assert rule_ver.id is not None

        # C. Add RuleSourceReference
        src_ref = RuleSourceReference(
            source_id="src_ftmo_faq_01",
            rule_version_id=rule_ver.id,
            parameter_key="profit_target_pct",
            source_type="official_faq",
            source_url="https://ftmo.com/en/faq/",
            document_clause="Trading Objectives Phase 1",
            captured_at=datetime.now(timezone.utc),
            verified_at=datetime.now(timezone.utc),
            verified_by="qa_engineer",
        )
        session.add(src_ref)
        session.commit()
        assert src_ref.id is not None

        # D. Test Immutability: publish version and attempt mutation
        rule_ver.publish()
        session.commit()
        assert rule_ver.is_published is True

        # Attempting to mutate parameters of published version must fail
        with pytest.raises(ValueError, match="Cannot mutate parameters of an immutable published"):
            rule_ver.parameters = {
                "profit_target_pct": {"state": "known", "numeric_value": 8.0, "unit": "%"}
            }

        # Attempting to mutate immutable identity fields must fail
        with pytest.raises(ValueError, match="Cannot modify 'rule_version_id'"):
            rule_ver.rule_version_id = "ftmo:std:p1@v2026.02-r2"

        session.rollback()

        # E. Unique Constraint: duplicate rule_version_id must fail
        dup_rule_ver = ChallengeRuleVersion(
            rule_version_id="ftmo:std:p1@v2026.01-r1",  # Same ID
            provider_id="ftmo",
            program_id="std",
            phase_id="p1",
            revision_number=2,
            effective_from=date(2026, 2, 1),
            parameters=valid_params,
        )
        session.add(dup_rule_ver)
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()

        # F. Link Account to AccountChallengeProfile
        account = session.query(Account).filter(~Account.id.in_(session.query(AccountChallengeProfile.account_id))).first()
        if not account:
            account = Account(name="B4.2 Test Account", provider="ftmo", account_type="evaluation", initial_balance=100000.0)
            session.add(account)
            session.flush()
        assert account is not None, "At least one account expected in database"

        profile = AccountChallengeProfile(
            account_id=account.id,
            provider_id="ftmo",
            program_id="std",
            phase_id="p1",
            applied_rule_version_id=rule_ver.id,
            account_size=100000.0,
            purchase_date=date(2026, 3, 1),
            applicability_status="active_confirmed",
            is_rule_pinned=True,
            custom_overrides={
                "custom_broker_spread_buffer": {"state": "known", "numeric_value": 0.2, "unit": "pips"}
            },
            notes="Account linked under strict grandfathering",
        )
        session.add(profile)
        session.commit()
        assert profile.id is not None

        # Unique constraint on account_id (1:1 relationship)
        dup_profile = AccountChallengeProfile(
            account_id=account.id,  # Same account_id
            provider_id="ftmo",
            program_id="std",
            phase_id="p1",
            account_size=100000.0,
        )
        session.add(dup_profile)
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()

        # G. Safety Restriction: Cannot delete ChallengeRuleVersion while referenced by AccountChallengeProfile
        # Re-fetch rule_ver in session
        rv_in_db = session.query(ChallengeRuleVersion).filter_by(id=rule_ver.id).one()
        session.delete(rv_in_db)
        with pytest.raises(IntegrityError):
            session.commit()
        session.rollback()

        # H. Custom Overrides validation: malformed override must be rejected
        with pytest.raises(ValueError):
            AccountChallengeProfile(
                account_id=999,
                provider_id="ftmo",
                program_id="std",
                phase_id="p1",
                account_size=100000.0,
                custom_overrides={"malformed": {"state": "known"}},  # Known without value
            )

    finally:
        session.close()
        engine.dispose()
