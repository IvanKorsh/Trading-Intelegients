import os
import tempfile
import pytest
from alembic.config import Config
from alembic import command
from sqlalchemy import create_engine, text

def test_alembic_migration_b7_on_isolated_sqlite():
    """
    Test running Alembic migrations up to head on an isolated temporary SQLite file.
    Verifies that b7_execution_exit_attachment_001 applies cleanly and supports ON DELETE SET NULL.
    """
    with tempfile.TemporaryDirectory() as tmpdir:
        test_db_path = os.path.join(tmpdir, "test_alembic.db").replace("\\", "/")
        test_db_url = f"sqlite:///{test_db_path}"

        alembic_cfg = Config("alembic.ini")
        alembic_cfg.set_main_option("sqlalchemy.url", test_db_url)

        # 1. Run migrations to head
        command.upgrade(alembic_cfg, "head")

        # 2. Inspect table schema and verify foreign key behavior
        engine = create_engine(test_db_url)
        try:
            with engine.connect() as conn:
                # Enable SQLite foreign keys
                conn.execute(text("PRAGMA foreign_keys = ON;"))

                # Check column exists in executions
                columns = [row[1] for row in conn.execute(text("PRAGMA table_info(executions);")).fetchall()]
                assert "exit_attachment_id" in columns, "Column exit_attachment_id must exist in executions table"

                # Create an account
                conn.execute(text("""
                    INSERT INTO accounts (id, name, provider, account_type, currency, default_risk_pct, is_active, created_at, updated_at)
                    VALUES (1, 'Test Acc', 'FTMO', 'Prop Challenge', 'USD', 1.0, 1, '2026-10-19 10:00:00', '2026-10-19 10:00:00');
                """))

                # Create a trading idea
                conn.execute(text("""
                    INSERT INTO trading_ideas (id, client_id, instrument, instrument_category, status, created_at, updated_at)
                    VALUES (1, 'client-1', 'EURUSD', 'Forex', 'open', '2026-10-19 10:00:00', '2026-10-19 10:00:00');
                """))

                # Insert an attachment (relative_path, original_filename, file_hash, mime_type, file_size)
                conn.execute(text("""
                    INSERT INTO attachments (id, relative_path, original_filename, file_hash, mime_type, file_size, created_at)
                    VALUES (10, 'attachments/test.png', 'test.png', 'hash123', 'image/png', 1024, '2026-10-19 10:00:00');
                """))

                # Insert an execution linked to the attachment
                conn.execute(text("""
                    INSERT INTO executions (
                        id, idea_id, account_id, direction, entry_date, timezone, actual_risk_pct, result,
                        exit_attachment_id, created_at, updated_at
                    )
                    VALUES (
                        100, 1, 1, 'Long', '2026-10-19', 'Europe/Kyiv', 1.0, 'Win',
                        10, '2026-10-19 10:00:00', '2026-10-19 10:00:00'
                    );
                """))
                conn.commit()

                # Verify link exists
                row = conn.execute(text("SELECT exit_attachment_id FROM executions WHERE id = 100;")).fetchone()
                assert row[0] == 10

                # Delete attachment and verify ON DELETE SET NULL sets exit_attachment_id to NULL
                conn.execute(text("DELETE FROM attachments WHERE id = 10;"))
                conn.commit()

                row_after = conn.execute(text("SELECT exit_attachment_id FROM executions WHERE id = 100;")).fetchone()
                assert row_after[0] is None, "Foreign key ON DELETE SET NULL must set exit_attachment_id to NULL when attachment is deleted"
        finally:
            engine.dispose()
