from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker, Session
from sqlalchemy.engine import Engine
from typing import Generator
import os

from backend.config import (
    settings,
    validate_database_target,
    is_production_database,
    is_test_environment,
    extract_sqlite_path,
)


def resolve_active_database_url() -> str:
    """
    Resolves the database URL strictly:
    - If DATABASE_URL is set, use it.
    - If DB_PATH is explicitly set, construct sqlite URL from it.
    - If in test environment without explicit isolated DB, default to :memory:
      NEVER falling back to production database.
    - Otherwise fallback to settings.DB_PATH.
    """
    url = os.getenv("DATABASE_URL")
    if url:
        return url

    db_path_env = os.getenv("DB_PATH")
    if db_path_env:
        resolved_path = extract_sqlite_path(db_path_env)
        if resolved_path:
            return f"sqlite:///{resolved_path.as_posix()}"

    if is_test_environment():
        # Prevent silent fallback to production in test runner
        return "sqlite:///:memory:"

    return f"sqlite:///{settings.DB_PATH.as_posix()}"


DATABASE_URL = resolve_active_database_url()

# Fail-closed validation against test isolation policy
validate_database_target(
    DATABASE_URL,
    allow_production=not is_test_environment(),
    operation_name="database engine creation"
)

engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False},
    echo=False
)


@event.listens_for(Engine, "connect")
def set_sqlite_pragma(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.execute("PRAGMA journal_mode=WAL")
    cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
