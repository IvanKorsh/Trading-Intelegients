from pathlib import Path
from pydantic import BaseModel
from typing import Union, Optional
import os
import sys

def get_base_dir() -> Path:
    if os.getenv("TRADING_BASE_DIR"):
        return Path(os.getenv("TRADING_BASE_DIR")).resolve()
    if getattr(sys, "frozen", False):
        exe_dir = Path(sys.executable).resolve().parent
        # Case A: dist/Trading Intelligence/Trading Intelligence.exe -> root is 2 levels up
        if (exe_dir.parent.parent / "data" / "trading_v2.db").is_file():
            return exe_dir.parent.parent
        # Case B: Trading Intelligence.exe alongside data/
        if (exe_dir / "data" / "trading_v2.db").is_file() or (exe_dir / "data").is_dir():
            return exe_dir
        # Case C: 1 level up
        if (exe_dir.parent / "data" / "trading_v2.db").is_file():
            return exe_dir.parent
        return exe_dir
    return Path(__file__).resolve().parent.parent

BASE_DIR = get_base_dir()
PROD_DB_PATH = (BASE_DIR / "data" / "trading_v2.db").resolve()

def get_frontend_dist_dir() -> Optional[Path]:
    candidates = []
    # 1. Bundled via PyInstaller (_MEIPASS)
    if hasattr(sys, "_MEIPASS"):
        candidates.append(Path(sys._MEIPASS) / "frontend" / "dist")
        candidates.append(Path(sys._MEIPASS) / "dist")
    # 2. Alongside executable in onedir mode
    if getattr(sys, "frozen", False):
        exe_dir = Path(sys.executable).resolve().parent
        candidates.append(exe_dir / "frontend" / "dist")
        candidates.append(exe_dir / "_internal" / "frontend" / "dist")
        candidates.append(exe_dir / "dist")
    # 3. Project BASE_DIR
    candidates.append(BASE_DIR / "frontend" / "dist")
    candidates.append(BASE_DIR / "_internal" / "frontend" / "dist")
    candidates.append(BASE_DIR / "dist")
    for c in candidates:
        if (c / "index.html").is_file():
            return c
    return None


def is_test_environment() -> bool:
    """Detects if current process is running in test / pytest mode."""
    if os.getenv("APP_ENV", "").lower() == "test":
        return True
    if "PYTEST_CURRENT_TEST" in os.environ:
        return True
    if any("pytest" in str(arg).lower() for arg in sys.argv):
        return True
    return False


def extract_sqlite_path(target: Union[str, Path, None]) -> Optional[Path]:
    """
    Extracts absolute canonical filesystem path from SQLite connection string or Path.
    Handles sqlite:///, sqlite://, file:, query parameters (?mode=ro), and relative paths.
    """
    if target is None:
        return None
    target_str = str(target).strip()
    if not target_str:
        return None
    if "?" in target_str:
        target_str = target_str.split("?", 1)[0]
    for prefix in ("sqlite:///", "sqlite://", "file:"):
        if target_str.startswith(prefix):
            target_str = target_str[len(prefix):]
    # Windows drive letter slash handling e.g. /D:/... -> D:/...
    if len(target_str) >= 3 and target_str[0] == "/" and target_str[2] == ":":
        target_str = target_str[1:]

    p = Path(target_str)
    if not p.is_absolute():
        p = (BASE_DIR / p).resolve()
    else:
        p = p.resolve()
    return p


def is_production_database(target: Union[str, Path, None]) -> bool:
    """Checks whether the target database path resolves to the canonical production database."""
    extracted = extract_sqlite_path(target)
    if extracted is None:
        return False
    return extracted == PROD_DB_PATH


def validate_database_target(
    target: Union[str, Path, None],
    allow_production: bool = False,
    operation_name: str = "database operation"
) -> Path:
    """
    Validates that database target does not breach isolation:
    1. Tests are strictly forbidden from targeting production database.
    2. Operations on production require explicit authorization.
    """
    extracted = extract_sqlite_path(target)
    if extracted is None:
        raise ValueError(f"Cannot resolve database path from target '{target}'")

    if is_test_environment() and extracted == PROD_DB_PATH:
        raise RuntimeError(
            f"FATAL ISOLATION BREACH: Test environment attempted {operation_name} "
            f"against production database '{extracted}'! Tests must strictly use an isolated database."
        )

    if extracted == PROD_DB_PATH and not allow_production:
        raise RuntimeError(
            f"CRITICAL PROTECTION: Refusing to perform {operation_name} on production database '{extracted}' "
            f"without explicit authorization."
        )
    return extracted


class Settings(BaseModel):
    APP_NAME: str = "Trading Intelligence V2"
    APP_VERSION: str = "2.0.0"
    APP_ENV: str = "test" if is_test_environment() else os.getenv("APP_ENV", "development").lower()

    # Storage Paths
    DATA_DIR: Path = Path(os.getenv("DATA_DIR", str(BASE_DIR / "data")))
    ATTACHMENTS_DIR: Path = Path(os.getenv("ATTACHMENTS_DIR", str(BASE_DIR / "data" / "attachments")))
    BACKUPS_DIR: Path = Path(os.getenv("BACKUPS_DIR", str(BASE_DIR / "data" / "backups")))
    DB_PATH: Path = Path(os.getenv("DB_PATH", str(PROD_DB_PATH)))

    DEFAULT_TIMEZONE: str = "Europe/Kyiv"
    CLEANUP_ORPHAN_HOURS: int = 48

    # Import Limits & Security
    MAX_IMPORT_FILE_SIZE: int = int(os.getenv("MAX_IMPORT_FILE_SIZE", str(50 * 1024 * 1024)))  # 50 MB
    MAX_UNCOMPRESSED_ZIP_SIZE: int = int(os.getenv("MAX_UNCOMPRESSED_ZIP_SIZE", str(100 * 1024 * 1024)))  # 100 MB
    MAX_ZIP_RATIO: float = float(os.getenv("MAX_ZIP_RATIO", "100.0"))  # Max compression ratio
    MAX_ZIP_FILE_COUNT: int = int(os.getenv("MAX_ZIP_FILE_COUNT", "1000"))  # Up to 1000 files in ZIP

    # AI Configuration (strictly read from env, never stored in DB or sent to frontend)
    AI_PROVIDER: str = os.getenv("AI_PROVIDER", "mock")  # mock, openai, anthropic, gemini
    AI_MODEL: str = os.getenv("AI_MODEL", "gpt-4o-mini")
    AI_API_KEY: Optional[str] = os.getenv("AI_API_KEY") or os.getenv("OPENAI_API_KEY")
    AI_BASE_URL: Optional[str] = os.getenv("AI_BASE_URL")
    AI_TIMEOUT_SECONDS: float = float(os.getenv("AI_TIMEOUT_SECONDS", "30.0"))
    AI_MAX_RETRIES: int = int(os.getenv("AI_MAX_RETRIES", "2"))
    AI_BUDGET_USD_LIMIT: float = float(os.getenv("AI_BUDGET_USD_LIMIT", "10.0"))


settings = Settings()

# In test mode, fail fast if DB_PATH was explicitly forced to production database
if is_test_environment():
    settings.APP_ENV = "test"
    if os.getenv("DB_PATH") and is_production_database(settings.DB_PATH):
        validate_database_target(
            settings.DB_PATH,
            allow_production=False,
            operation_name="settings initialization"
        )

# Ensure directories exist
settings.ATTACHMENTS_DIR.mkdir(parents=True, exist_ok=True)
settings.BACKUPS_DIR.mkdir(parents=True, exist_ok=True)
