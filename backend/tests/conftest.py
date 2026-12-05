import os
import sys

# Guarantee test environment mode for all test discovery and execution
os.environ["APP_ENV"] = "test"

import pytest
import shutil
import tempfile
from pathlib import Path
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from fastapi.testclient import TestClient

from backend.config import settings, PROD_DB_PATH, extract_sqlite_path, is_production_database
from backend.database import Base, get_db
import backend.models
from backend.main import app


@pytest.fixture(scope="session", autouse=True)
def enforce_test_isolation_guard():
    """
    Session-level guard that verifies no test environment configuration
    can accidentally touch the production database.
    """
    # Verify no environment variables point to production database
    for var in ("DB_PATH", "DATABASE_URL"):
        val = os.environ.get(var)
        if val:
            extracted = extract_sqlite_path(val)
            if extracted == PROD_DB_PATH:
                raise RuntimeError(
                    f"FATAL ISOLATION BREACH: Environment variable '{var}' points to production database '{val}'! "
                    f"Test execution is strictly prohibited against production."
                )

    # Verify settings.DB_PATH does not resolve to production database
    if is_production_database(settings.DB_PATH):
        # In test mode without an isolated DB, redirect DB_PATH to a safe sentinel
        sentinel_dir = Path(tempfile.mkdtemp(prefix="sentinel_test_db_"))
        settings.DB_PATH = sentinel_dir / "sentinel.db"


@pytest.fixture(scope="session")
def test_temp_dir():
    temp_dir = tempfile.mkdtemp(prefix="test_trading_v2_")
    yield Path(temp_dir)
    shutil.rmtree(temp_dir, ignore_errors=True)


@pytest.fixture(scope="function")
def isolated_env(test_temp_dir, monkeypatch):
    test_data_dir = test_temp_dir / "data"
    test_attachments_dir = test_data_dir / "attachments"
    test_backups_dir = test_data_dir / "backups"
    test_db_path = test_data_dir / "test_trading.db"

    test_attachments_dir.mkdir(parents=True, exist_ok=True)
    test_backups_dir.mkdir(parents=True, exist_ok=True)

    monkeypatch.setattr(settings, "DATA_DIR", test_data_dir)
    monkeypatch.setattr(settings, "ATTACHMENTS_DIR", test_attachments_dir)
    monkeypatch.setattr(settings, "BACKUPS_DIR", test_backups_dir)
    monkeypatch.setattr(settings, "DB_PATH", test_db_path)
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{test_db_path.as_posix()}")

    test_engine = create_engine(
        f"sqlite:///{test_db_path.as_posix()}",
        connect_args={"check_same_thread": False}
    )

    @event.listens_for(test_engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()

    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    yield {
        "engine": test_engine,
        "SessionLocal": TestingSessionLocal,
        "db_path": test_db_path,
        "attachments_dir": test_attachments_dir,
        "backups_dir": test_backups_dir
    }

    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=test_engine)
    test_engine.dispose()


@pytest.fixture(scope="function")
def client(isolated_env):
    return TestClient(app)


@pytest.fixture(scope="function")
def db_session(isolated_env):
    db = isolated_env["SessionLocal"]()
    try:
        yield db
    finally:
        db.close()
