from logging.config import fileConfig
import os
from pathlib import Path
from sqlalchemy import engine_from_config
from sqlalchemy import pool

from alembic import context
import backend.config as backend_config
from backend.database import Base, DATABASE_URL
import backend.models

# this is the Alembic Config object, which provides
# access to the values within the .ini file in use.
config = context.config

# Interpret the config file for Python logging.
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata

# Priority for target database resolution:
# 1. DATABASE_URL from environment
# 2. DB_PATH from environment
# 3. sqlalchemy.url from alembic.ini config (or set_main_option)
resolved_db_url = os.getenv("DATABASE_URL")
if not resolved_db_url and os.getenv("DB_PATH"):
    resolved_path = backend_config.extract_sqlite_path(os.environ["DB_PATH"])
    if resolved_path:
        resolved_db_url = f"sqlite:///{resolved_path.as_posix()}"

if resolved_db_url:
    config.set_main_option("sqlalchemy.url", resolved_db_url)
else:
    resolved_db_url = config.get_main_option("sqlalchemy.url")

# Strict check: Test environment must NEVER target production database
if backend_config.is_test_environment() and backend_config.is_production_database(resolved_db_url):
    raise RuntimeError(
        f"FATAL ISOLATION BREACH: Alembic cannot execute migrations against production database "
        f"'{resolved_db_url}' under test environment! Use an isolated temporary database."
    )


DOWNGRADE_RECOVERY_PHRASE = "I_CONFIRM_PRODUCTION_DOWNGRADE_AND_DATA_LOSS"


def validate_pre_run_migration_safety() -> None:
    """
    CRITICAL PRE-RUN GUARD:
    Executes BEFORE context.run_migrations() and BEFORE any transaction, DDL, or DML.
    Determines real target database path, checks if it is production,
    inspects all planned migration steps, and enforces strict fail-closed authorization.
    """
    target_url = config.get_main_option("sqlalchemy.url")
    is_prod = backend_config.is_production_database(target_url)

    if not is_prod:
        # Isolated non-production databases (test/temp) are permitted freely
        return

    # Target IS production database!
    if backend_config.is_test_environment():
        raise RuntimeError(
            f"FATAL ISOLATION BREACH: Alembic migration execution against production database "
            f"'{target_url}' is strictly forbidden in test mode! Use an isolated temporary database."
        )

    # Inspect planned migration steps
    mc = context.get_context()
    if mc._migrations_fn is None:
        return

    heads = mc.get_current_heads()
    try:
        planned_steps = list(mc._migrations_fn(heads, mc))
    except Exception as e:
        raise RuntimeError(f"CRITICAL PROTECTION: Failed to resolve planned migration steps: {e}")

    if not planned_steps:
        # Read-only operations like 'alembic current' have 0 migration steps
        return

    has_downgrade = any(getattr(step, "is_downgrade", False) for step in planned_steps)
    has_upgrade = any(not getattr(step, "is_downgrade", False) for step in planned_steps)

    if has_downgrade:
        # Default ban on production downgrade. Requires strict, explicit recovery confirmation string.
        actual_auth = os.getenv("CONFIRM_PRODUCTION_DOWNGRADE", "").strip()
        if actual_auth != DOWNGRADE_RECOVERY_PHRASE:
            raise RuntimeError(
                "CRITICAL RECOVERY PROTECTION: Migration downgrade on production database is strictly "
                "prohibited by default. Production downgrade can only be performed as an explicitly authorized "
                f"recovery procedure requiring CONFIRM_PRODUCTION_DOWNGRADE='{DOWNGRADE_RECOVERY_PHRASE}'. "
                "Execution aborted BEFORE any schema or data modifications."
            )

    if has_upgrade:
        # Requires explicit confirmation flag for production upgrade
        if os.getenv("CONFIRM_PRODUCTION_MIGRATION") != "1":
            raise RuntimeError(
                "CRITICAL PROTECTION: Migration upgrade on production database is blocked before execution. "
                "To apply migrations to production SQLite, you must explicitly set 'CONFIRM_PRODUCTION_MIGRATION=1'. "
                "Execution aborted BEFORE any schema or data modifications."
            )


def fail_closed_migration_guard(ctx, step, heads, run_args):
    """
    Secondary in-flight fail-closed guard executed on every migration step before commit:
    - Defense-in-depth: verifies authorization if step is reached.
    """
    target_url = config.get_main_option("sqlalchemy.url")
    is_prod = backend_config.is_production_database(target_url)
    is_upgrade = getattr(step, "is_upgrade", True)
    is_down = not is_upgrade

    if is_prod:
        if backend_config.is_test_environment():
            raise RuntimeError(
                f"FATAL ISOLATION BREACH: Cannot apply migration to production database "
                f"'{target_url}' in test mode!"
            )

        if is_down:
            if os.getenv("CONFIRM_PRODUCTION_DOWNGRADE", "").strip() != DOWNGRADE_RECOVERY_PHRASE:
                raise RuntimeError(
                    "CRITICAL RECOVERY PROTECTION: Migration downgrade on production database is strictly blocked."
                )
        else:
            if os.getenv("CONFIRM_PRODUCTION_MIGRATION") != "1":
                raise RuntimeError(
                    "CRITICAL PROTECTION: Migration on production database is blocked."
                )


def run_migrations_offline() -> None:
    """Run migrations in 'offline' mode."""
    url = config.get_main_option("sqlalchemy.url")
    if backend_config.is_test_environment() and backend_config.is_production_database(url):
        raise RuntimeError("FATAL ISOLATION BREACH: Offline migration against production blocked in test mode.")

    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        render_as_batch=True,
        on_version_apply=fail_closed_migration_guard,
    )

    validate_pre_run_migration_safety()

    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations in 'online' mode."""
    target_url = config.get_main_option("sqlalchemy.url")
    if backend_config.is_test_environment() and backend_config.is_production_database(target_url):
        raise RuntimeError("FATAL ISOLATION BREACH: Online migration against production blocked in test mode.")

    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            render_as_batch=True,
            on_version_apply=fail_closed_migration_guard,
        )

        # Primary pre-run guard: blocks execution BEFORE any DDL, DML, or transaction
        validate_pre_run_migration_safety()

        # SQLite batch table recreation must run with PRAGMA foreign_keys = OFF
        # to prevent cascade triggers from deleting related child records
        if connection.dialect.name == "sqlite":
            connection.exec_driver_sql("PRAGMA foreign_keys = OFF")

        with context.begin_transaction():
            context.run_migrations()
        connection.commit()

        # Validate that no foreign key constraints were violated
        if connection.dialect.name == "sqlite":
            connection.exec_driver_sql("PRAGMA foreign_keys = ON")
            fk_violations = connection.exec_driver_sql("PRAGMA foreign_key_check").fetchall()
            if fk_violations:
                raise RuntimeError(f"Foreign key violations detected after migration: {fk_violations}")


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
