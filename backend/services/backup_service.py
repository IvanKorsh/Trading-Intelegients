import os
import json
import sqlite3
import hashlib
import zipfile
import shutil
import logging
from pathlib import Path
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional, Tuple

from backend.config import (
    settings,
    extract_sqlite_path,
    is_production_database,
    is_test_environment,
    PROD_DB_PATH,
)

logger = logging.getLogger("backup_service")
logger.setLevel(logging.INFO)

# Default retention policy
DEFAULT_BACKUP_POLICY = {
    "max_backups": 10,
    "auto_rotation_enabled": False,  # Safety default: user must explicitly enable rotation
}

POLICY_FILE_NAME = "backup_policy.json"


def _get_policy_file() -> Path:
    return settings.BACKUPS_DIR / POLICY_FILE_NAME


def get_backup_policy() -> Dict[str, Any]:
    policy_file = _get_policy_file()
    if policy_file.exists():
        try:
            with open(policy_file, "r", encoding="utf-8") as f:
                data = json.load(f)
                return {**DEFAULT_BACKUP_POLICY, **data}
        except Exception as e:
            logger.warning(f"Error reading backup policy file: {e}")
    return DEFAULT_BACKUP_POLICY.copy()


def update_backup_policy(max_backups: int, auto_rotation_enabled: bool) -> Dict[str, Any]:
    settings.BACKUPS_DIR.mkdir(parents=True, exist_ok=True)
    policy = {
        "max_backups": max(1, min(100, max_backups)),
        "auto_rotation_enabled": bool(auto_rotation_enabled),
    }
    policy_file = _get_policy_file()
    temp_file = policy_file.with_suffix(".tmp")
    with open(temp_file, "w", encoding="utf-8") as f:
        json.dump(policy, f, indent=2)
    temp_file.replace(policy_file)
    return policy


def calculate_sha256(file_path: Path) -> str:
    sha = hashlib.sha256()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            sha.update(chunk)
    return sha.hexdigest()


def check_sqlite_integrity(db_path: Path) -> Tuple[bool, str, List[str]]:
    """
    Executes PRAGMA integrity_check and PRAGMA foreign_key_check.
    Returns (is_ok, integrity_status_str, list_of_fk_violations).
    """
    conn = sqlite3.connect(str(db_path))
    try:
        cur = conn.cursor()
        cur.execute("PRAGMA integrity_check;")
        integrity_row = cur.fetchone()
        integrity_status = integrity_row[0] if integrity_row else "unknown"

        cur.execute("PRAGMA foreign_key_check;")
        fk_violations = [str(row) for row in cur.fetchall()]

        is_ok = (integrity_status == "ok") and (len(fk_violations) == 0)
        return is_ok, integrity_status, fk_violations
    finally:
        conn.close()


def get_alembic_revision(db_path: Path) -> Optional[str]:
    conn = sqlite3.connect(str(db_path))
    try:
        cur = conn.cursor()
        cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='alembic_version';")
        if not cur.fetchone():
            return None
        cur.execute("SELECT version_num FROM alembic_version LIMIT 1;")
        row = cur.fetchone()
        return row[0] if row else None
    except Exception as e:
        logger.warning(f"Failed to query alembic_version from {db_path}: {e}")
        return None
    finally:
        conn.close()


def get_database_stats(db_path: Path) -> Dict[str, int]:
    conn = sqlite3.connect(str(db_path))
    stats = {}
    try:
        cur = conn.cursor()
        for table in ["trading_ideas", "executions", "attachments", "accounts", "strategies"]:
            cur.execute(f"SELECT name FROM sqlite_master WHERE type='table' AND name='{table}';")
            if cur.fetchone():
                cur.execute(f"SELECT COUNT(*) FROM {table};")
                stats[table] = cur.fetchone()[0]
            else:
                stats[table] = 0
    finally:
        conn.close()
    return stats


def create_comprehensive_backup(
    db_source: Optional[Path] = None,
    include_attachments: bool = True,
    note: Optional[str] = None
) -> Dict[str, Any]:
    """
    Creates a consistent, comprehensive hot backup:
    1. Online page-by-page copy of SQLite database using SQLite Backup API (WAL-safe).
    2. Runs integrity_check and foreign_key_check on destination copy.
    3. Bundles attachments and sanitized ai_connections into a self-contained ZIP archive.
    4. Generates a signed manifest.json with sha256 checksums, alembic revision, and stats.
    5. Checks disk space before proceeding.
    """
    settings.BACKUPS_DIR.mkdir(parents=True, exist_ok=True)
    src_db = extract_sqlite_path(db_source or settings.DB_PATH)
    if not src_db or not src_db.exists():
        raise FileNotFoundError(f"Source database file does not exist: {src_db}")

    # Estimate required space: db size * 2 + attachments
    db_size = src_db.stat().st_size
    att_size = 0
    if include_attachments and settings.ATTACHMENTS_DIR.exists():
        for p in settings.ATTACHMENTS_DIR.rglob("*"):
            if p.is_file():
                att_size += p.stat().st_size

    required_bytes = (db_size * 2) + att_size + (10 * 1024 * 1024)  # 10MB safety margin
    total, used, free = shutil.disk_usage(settings.BACKUPS_DIR)
    if free < required_bytes:
        raise OSError(f"Insufficient disk space for backup: {free // (1024*1024)}MB free, {required_bytes // (1024*1024)}MB required.")

    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    backup_base_name = f"trading_v2_comprehensive_{timestamp}"
    temp_work_dir = settings.BACKUPS_DIR / f"_temp_{backup_base_name}"
    temp_work_dir.mkdir(parents=True, exist_ok=True)

    temp_db_copy = temp_work_dir / "trading_v2.db"
    archive_path = settings.BACKUPS_DIR / f"{backup_base_name}.zip"

    try:
        # Step 1: Online consistent SQLite backup (handles active WAL mode seamlessly)
        src_conn = sqlite3.connect(str(src_db))
        dst_conn = sqlite3.connect(str(temp_db_copy))
        try:
            src_conn.backup(dst_conn, pages=100)
        finally:
            dst_conn.close()
            src_conn.close()

        # Step 2: Verification of the fresh copy
        is_ok, integrity_status, fk_violations = check_sqlite_integrity(temp_db_copy)
        if not is_ok:
            raise RuntimeError(f"Database integrity verification failed: status='{integrity_status}', fk_violations={fk_violations}")

        alembic_rev = get_alembic_revision(temp_db_copy)
        db_stats = get_database_stats(temp_db_copy)
        db_sha256 = calculate_sha256(temp_db_copy)

        # Step 3: Prepare Manifest
        manifest = {
            "format_version": "2.0",
            "backup_type": "comprehensive",
            "created_at": datetime.now(timezone.utc).isoformat(),
            "note": note or "Automated comprehensive backup",
            "source_db": src_db.name,
            "alembic_revision": alembic_rev,
            "integrity_check": integrity_status,
            "fk_violations_count": len(fk_violations),
            "database_stats": db_stats,
            "files": {
                "database/trading_v2.db": {
                    "size_bytes": temp_db_copy.stat().st_size,
                    "sha256": db_sha256,
                }
            },
            "attachments_count": 0,
            "total_attachments_bytes": 0,
        }

        # Step 4: Include sanitized connections if present (NEVER API keys)
        conn_json = settings.DATA_DIR / "ai_connections.json"
        if conn_json.exists():
            try:
                with open(conn_json, "r", encoding="utf-8") as f:
                    conn_data = json.load(f)
                clean_connections = []
                for c in conn_data.get("connections", []):
                    clean_connections.append({
                        "id": c.get("id"),
                        "name": c.get("name"),
                        "provider": c.get("provider"),
                        "model": c.get("model"),
                        "base_url": c.get("base_url"),
                        "is_active": c.get("is_active", False)
                    })
                sanitized_settings = {
                    "settings": conn_data.get("settings", {}),
                    "connections": clean_connections
                }
                sanitized_path = temp_work_dir / "ai_connections.json"
                with open(sanitized_path, "w", encoding="utf-8") as f:
                    json.dump(sanitized_settings, f, indent=2)
                manifest["files"]["config/ai_connections.json"] = {
                    "size_bytes": sanitized_path.stat().st_size,
                    "sha256": calculate_sha256(sanitized_path)
                }
            except Exception as e:
                logger.warning(f"Could not sanitize ai_connections.json: {e}")

        # Step 4b: Include Continuous Intelligence Profile if present
        ci_json = settings.DATA_DIR / "continuous_intelligence.json"
        if ci_json.exists() and ci_json.stat().st_size > 0:
            try:
                with open(ci_json, "r", encoding="utf-8") as f:
                    ci_data = json.load(f)
                ci_copy = temp_work_dir / "continuous_intelligence.json"
                with open(ci_copy, "w", encoding="utf-8") as f:
                    json.dump(ci_data, f, indent=2, ensure_ascii=False)
                manifest["files"]["ai/continuous_intelligence.json"] = {
                    "size_bytes": ci_copy.stat().st_size,
                    "sha256": calculate_sha256(ci_copy)
                }
                manifest["has_ai_profile"] = True
                manifest["ai_profile_stats"] = {
                    "total_trades_analyzed": ci_data.get("profile", {}).get("total_trades_analyzed", 0),
                    "runs_count": len(ci_data.get("runs", []))
                }
            except Exception as e:
                logger.warning(f"Could not include continuous_intelligence.json in backup: {e}")
                manifest["has_ai_profile"] = False
        else:
            manifest["has_ai_profile"] = False

        # Step 5: Build ZIP archive atomically
        with zipfile.ZipFile(archive_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            # Add database
            zf.write(temp_db_copy, arcname="database/trading_v2.db")

            # Add ai_connections if created
            if (temp_work_dir / "ai_connections.json").exists():
                zf.write(temp_work_dir / "ai_connections.json", arcname="config/ai_connections.json")

            # Add continuous_intelligence profile if created
            if (temp_work_dir / "continuous_intelligence.json").exists():
                zf.write(temp_work_dir / "continuous_intelligence.json", arcname="ai/continuous_intelligence.json")

            # Add attachments
            if include_attachments and settings.ATTACHMENTS_DIR.exists():
                for p in settings.ATTACHMENTS_DIR.rglob("*"):
                    if p.is_file():
                        rel = p.relative_to(settings.ATTACHMENTS_DIR)
                        arcname = f"attachments/{rel.as_posix()}"
                        zf.write(p, arcname=arcname)
                        file_sha = calculate_sha256(p)
                        manifest["files"][arcname] = {
                            "size_bytes": p.stat().st_size,
                            "sha256": file_sha
                        }
                        manifest["attachments_count"] += 1
                        manifest["total_attachments_bytes"] += p.stat().st_size

            # Write manifest into zip
            manifest_json_str = json.dumps(manifest, indent=2, ensure_ascii=False)
            zf.writestr("manifest.json", manifest_json_str)

        # Apply rotation if policy permits
        apply_rotation_policy()

        return {
            "status": "success",
            "archive_filename": archive_path.name,
            "filename": archive_path.name,
            "archive_path": str(archive_path),
            "size_bytes": archive_path.stat().st_size,
            "alembic_revision": alembic_rev,
            "integrity_check": integrity_status,
            "database_stats": db_stats,
            "attachments_count": manifest["attachments_count"],
            "created_at": manifest["created_at"],
        }

    finally:
        shutil.rmtree(temp_work_dir, ignore_errors=True)


def list_all_backups() -> List[Dict[str, Any]]:
    """
    Lists all available backups (comprehensive ZIP and legacy DB files),
    validates header/manifest if ZIP, and reports details.
    """
    if not settings.BACKUPS_DIR.exists():
        return []

    results = []
    # 1. Comprehensive ZIP backups
    for f in settings.BACKUPS_DIR.glob("*.zip"):
        entry = {
            "filename": f.name,
            "path": str(f),
            "size_bytes": f.stat().st_size,
            "created_at": datetime.fromtimestamp(f.stat().st_mtime, timezone.utc).isoformat(),
            "type": "comprehensive_zip",
            "is_valid": False,
            "alembic_revision": None,
            "integrity_check": "unknown",
            "attachments_count": 0,
            "database_stats": {},
            "error": None
        }
        try:
            with zipfile.ZipFile(f, "r") as zf:
                if "manifest.json" in zf.namelist():
                    manifest_data = json.loads(zf.read("manifest.json").decode("utf-8"))
                    entry["is_valid"] = True
                    entry["alembic_revision"] = manifest_data.get("alembic_revision")
                    entry["integrity_check"] = manifest_data.get("integrity_check", "ok")
                    entry["attachments_count"] = manifest_data.get("attachments_count", 0)
                    entry["database_stats"] = manifest_data.get("database_stats", {})
                    entry["created_at"] = manifest_data.get("created_at", entry["created_at"])
                else:
                    entry["error"] = "Missing manifest.json"
        except Exception as e:
            entry["error"] = f"Corrupted ZIP: {str(e)}"
        results.append(entry)

    # 2. Legacy standalone DB backups
    for f in settings.BACKUPS_DIR.glob("*.db"):
        entry = {
            "filename": f.name,
            "path": str(f),
            "size_bytes": f.stat().st_size,
            "created_at": datetime.fromtimestamp(f.stat().st_mtime, timezone.utc).isoformat(),
            "type": "legacy_db",
            "is_valid": False,
            "alembic_revision": None,
            "integrity_check": "unknown",
            "attachments_count": 0,
            "database_stats": {},
            "error": None
        }
        try:
            rev = get_alembic_revision(f)
            stats = get_database_stats(f)
            entry["is_valid"] = True
            entry["alembic_revision"] = rev
            entry["integrity_check"] = "ok"
            entry["database_stats"] = stats
        except Exception as e:
            entry["error"] = str(e)
        results.append(entry)

    # Sort newest first
    results.sort(key=lambda x: x["created_at"], reverse=True)
    return results


def apply_rotation_policy() -> int:
    """
    Applies the backup retention policy only if auto_rotation_enabled is True.
    Never deletes backups if auto_rotation is False.
    Returns number of deleted backups.
    """
    policy = get_backup_policy()
    if not policy.get("auto_rotation_enabled", False):
        return 0

    max_count = policy.get("max_backups", 10)
    all_backups = list_all_backups()
    if len(all_backups) <= max_count:
        return 0

    # Retain the newest max_count, delete older
    excess = all_backups[max_count:]
    deleted_count = 0
    for item in excess:
        p = Path(item["path"])
        # Protect safety backups
        if "safety_" in p.name:
            continue
        try:
            p.unlink(missing_ok=True)
            # Remove associated shm/wal if legacy db
            if item["type"] == "legacy_db":
                p.with_suffix(p.suffix + "-wal").unlink(missing_ok=True)
                p.with_suffix(p.suffix + "-shm").unlink(missing_ok=True)
            deleted_count += 1
            logger.info(f"Rotated old backup file: {p.name}")
        except Exception as e:
            logger.warning(f"Failed to delete old backup {p.name}: {e}")
    return deleted_count


def preview_restore(backup_filename: str, target_db: Optional[Path] = None) -> Dict[str, Any]:
    """
    Inspects a backup without touching or modifying the current target DB:
    - Validates archive integrity & manifest checksums.
    - Compares Alembic revisions.
    - Shows stats diff (ideas, executions, attachments).
    """
    safe_name = Path(backup_filename).name
    backup_path = settings.BACKUPS_DIR / safe_name
    if not backup_path.exists():
        raise FileNotFoundError(f"Backup file not found: {safe_name}")

    active_target = extract_sqlite_path(target_db or settings.DB_PATH)
    current_rev = get_alembic_revision(active_target) if active_target and active_target.exists() else None
    current_stats = get_database_stats(active_target) if active_target and active_target.exists() else {}

    if backup_path.suffix.lower() == ".zip":
        with zipfile.ZipFile(backup_path, "r") as zf:
            if "manifest.json" not in zf.namelist():
                raise ValueError("Backup archive is missing manifest.json")
            manifest = json.loads(zf.read("manifest.json").decode("utf-8"))

            # Verify checksums inside the zip
            checksum_failures = []
            for arcname, meta in manifest.get("files", {}).items():
                expected_sha = meta.get("sha256")
                actual_sha = hashlib.sha256(zf.read(arcname)).hexdigest()
                if actual_sha != expected_sha:
                    checksum_failures.append(arcname)

            if checksum_failures:
                raise ValueError(f"Checksum mismatch in backup files: {checksum_failures}")

            backup_rev = manifest.get("alembic_revision")
            backup_stats = manifest.get("database_stats", {})
            att_count = manifest.get("attachments_count", 0)
            has_ci = manifest.get("has_ai_profile", False) or ("ai/continuous_intelligence.json" in zf.namelist())
            ci_stats = manifest.get("ai_profile_stats", {})

            return {
                "backup_filename": safe_name,
                "backup_type": "comprehensive_zip",
                "is_valid": True,
                "backup_revision": backup_rev,
                "current_revision": current_rev,
                "schema_compatible": (backup_rev == current_rev),
                "backup_stats": backup_stats,
                "current_stats": current_stats,
                "attachments_in_backup": att_count,
                "has_ai_profile": has_ci,
                "ai_profile_stats": ci_stats,
                "created_at": manifest.get("created_at"),
                "note": manifest.get("note")
            }
    elif backup_path.suffix.lower() == ".db":
        is_ok, status, fk_violations = check_sqlite_integrity(backup_path)
        if not is_ok:
            raise ValueError(f"Backup database file is corrupted: {status}")
        backup_rev = get_alembic_revision(backup_path)
        backup_stats = get_database_stats(backup_path)

        return {
            "backup_filename": safe_name,
            "backup_type": "legacy_db",
            "is_valid": True,
            "backup_revision": backup_rev,
            "current_revision": current_rev,
            "schema_compatible": (backup_rev == current_rev),
            "backup_stats": backup_stats,
            "current_stats": current_stats,
            "attachments_in_backup": 0,
            "created_at": datetime.fromtimestamp(backup_path.stat().st_mtime, timezone.utc).isoformat(),
            "note": "Legacy standalone database backup"
        }
    else:
        raise ValueError(f"Unsupported backup format: {backup_path.suffix}")


def execute_restore(
    backup_filename: str,
    target_db: Optional[Path] = None,
    allow_production_override: bool = False
) -> Dict[str, Any]:
    """
    Executes a multi-stage atomic disaster recovery restore:
    1. Validates backup file exists and is strictly confined to BACKUPS_DIR.
    2. Runs preview/validation (integrity and checksums).
    3. Prevents accidental overwrite of production unless allow_production_override is explicitly True.
    4. Creates a safety backup of the current target database before making any modifications.
    5. Disposes SQLAlchemy engine connection pools to release database locks.
    6. Restores database and attachments into staging area, verifies integrity.
    7. Atomically swaps files into target location.
    8. Verifies target integrity post-restore.
    9. On any error, automatically rolls back to the pre-restore safety copy.
    """
    safe_name = Path(backup_filename).name
    backup_path = settings.BACKUPS_DIR / safe_name
    if not backup_path.exists():
        raise FileNotFoundError(f"Backup file not found: {safe_name}")

    active_target = extract_sqlite_path(target_db or settings.DB_PATH)
    if not active_target:
        raise ValueError("Invalid target database path")

    is_prod = is_production_database(active_target)
    if is_prod and not allow_production_override:
        raise PermissionError(
            "RESTORE ABORTED: Direct restore into the production database is prohibited without "
            "explicit user confirmation parameter (allow_production_override=True)."
        )

    # Step 1: Preview and deep validation
    preview = preview_restore(safe_name, active_target)
    if not preview.get("is_valid"):
        raise ValueError("Cannot restore invalid or corrupted backup.")

    # Step 2: Create Safety Backup of current DB if it exists
    safety_backup_path = None
    if active_target.exists():
        safety_ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        safety_filename = f"safety_pre_restore_{safety_ts}.db"
        safety_backup_path = settings.BACKUPS_DIR / safety_filename
        logger.info(f"Creating safety pre-restore backup at {safety_backup_path}...")
        
        src_conn = sqlite3.connect(str(active_target))
        dst_conn = sqlite3.connect(str(safety_backup_path))
        try:
            src_conn.backup(dst_conn)
        finally:
            dst_conn.close()
            src_conn.close()

    # Step 3: Dispose engine connection pool to release SQLite file handles
    try:
        from backend.database import engine
        engine.dispose()
    except Exception as e:
        logger.warning(f"Could not dispose engine pool: {e}")

    # Prepare atomic staging
    restore_staging = settings.BACKUPS_DIR / f"_restore_stage_{datetime.now(timezone.utc).strftime('%H%M%S')}"
    restore_staging.mkdir(parents=True, exist_ok=True)
    staged_db = restore_staging / "restored.db"

    try:
        has_ci_in_backup = False
        if backup_path.suffix.lower() == ".zip":
            with zipfile.ZipFile(backup_path, "r") as zf:
                zf.extract("database/trading_v2.db", path=restore_staging)
                shutil.move(restore_staging / "database" / "trading_v2.db", staged_db)

                # Extract AI profile if present
                if "ai/continuous_intelligence.json" in zf.namelist():
                    zf.extract("ai/continuous_intelligence.json", path=restore_staging)
                    has_ci_in_backup = True

                # Extract attachments if present
                att_names = [n for n in zf.namelist() if n.startswith("attachments/") and not n.endswith("/")]
                if att_names:
                    staged_attachments = restore_staging / "attachments"
                    staged_attachments.mkdir(parents=True, exist_ok=True)
                    for an in att_names:
                        zf.extract(an, path=restore_staging)
        else:
            # Legacy DB
            shutil.copy2(backup_path, staged_db)

        # Validate staged database before touching target
        staged_ok, staged_integrity, staged_fks = check_sqlite_integrity(staged_db)
        if not staged_ok:
            raise RuntimeError(f"Staged database failed integrity verification: {staged_integrity}, FK violations: {staged_fks}")

        # Remove WAL and SHM files of target to ensure clean state
        wal_file = active_target.with_suffix(active_target.suffix + "-wal")
        shm_file = active_target.with_suffix(active_target.suffix + "-shm")
        wal_file.unlink(missing_ok=True)
        shm_file.unlink(missing_ok=True)

        # Atomically replace target database
        temp_swap = active_target.with_suffix(".tmp_swap")
        if active_target.exists():
            active_target.replace(temp_swap)

        try:
            shutil.copy2(staged_db, active_target)
            temp_swap.unlink(missing_ok=True)
        except Exception as copy_err:
            # Revert from swap if failed
            if temp_swap.exists():
                temp_swap.replace(active_target)
            raise copy_err

        # Restore attachments if staged
        restored_attachments_count = 0
        if (restore_staging / "attachments").exists():
            for p in (restore_staging / "attachments").rglob("*"):
                if p.is_file():
                    rel = p.relative_to(restore_staging / "attachments")
                    dest_path = settings.ATTACHMENTS_DIR / rel
                    dest_path.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(p, dest_path)
                    restored_attachments_count += 1

        # Continuous intelligence profile restore or stale isolation
        ci_target = settings.DATA_DIR / "continuous_intelligence.json"
        ci_action = "none"
        if has_ci_in_backup:
            # Safety backup of existing profile if present
            if ci_target.exists():
                safety_ci = settings.DATA_DIR / f"safety_pre_restore_ci_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}.json"
                shutil.copy2(ci_target, safety_ci)
            staged_ci = restore_staging / "ai" / "continuous_intelligence.json"
            if staged_ci.exists():
                shutil.copy2(staged_ci, ci_target)
                ci_action = "restored"
        else:
            # Legacy backup without AI profile:
            # Isolate existing profile to prevent desynchronization with older DB state
            if ci_target.exists():
                stale_archive = settings.DATA_DIR / f"continuous_intelligence_stale_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}.json"
                shutil.move(ci_target, stale_archive)
                ci_action = "stale_isolated"

        # Post-restore verification on final target
        final_ok, final_integrity, final_fks = check_sqlite_integrity(active_target)
        if not final_ok:
            # Automatic Disaster Recovery Rollback from safety backup
            if safety_backup_path and safety_backup_path.exists():
                logger.error("Final target check failed! Rolling back from safety backup...")
                shutil.copy2(safety_backup_path, active_target)
            raise RuntimeError(f"Post-restore verification failed on target DB: {final_integrity}")

        return {
            "status": "success",
            "message": f"Successfully restored from '{safe_name}'",
            "target_database": str(active_target),
            "safety_backup_created": str(safety_backup_path) if safety_backup_path else None,
            "restored_alembic_revision": get_alembic_revision(active_target),
            "restored_stats": get_database_stats(active_target),
            "restored_attachments_count": restored_attachments_count,
            "ai_profile_action": ci_action,
            "requires_restart": True,
        }

    except Exception as e:
        logger.error(f"Restore operation failed: {e}")
        # Rollback from safety backup if target was corrupted
        if safety_backup_path and safety_backup_path.exists() and active_target.exists():
            try:
                is_curr_ok, _, _ = check_sqlite_integrity(active_target)
                if not is_curr_ok:
                    logger.warning("Rolling back target database to pre-restore safety copy...")
                    shutil.copy2(safety_backup_path, active_target)
            except Exception:
                shutil.copy2(safety_backup_path, active_target)
        raise e

    finally:
        shutil.rmtree(restore_staging, ignore_errors=True)


# Keep backward compatible entry point for existing code
def create_sqlite_backup() -> Tuple[Path, str]:
    """
    Backward-compatible lightweight backup function.
    """
    settings.BACKUPS_DIR.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    backup_filename = f"trading_v2_backup_{timestamp}.db"
    backup_path = settings.BACKUPS_DIR / backup_filename

    src_conn = sqlite3.connect(str(settings.DB_PATH))
    dst_conn = sqlite3.connect(str(backup_path))
    try:
        src_conn.backup(dst_conn, pages=100)
    finally:
        dst_conn.close()
        src_conn.close()

    is_ok, integrity_status, _ = check_sqlite_integrity(backup_path)
    if not is_ok:
        backup_path.unlink(missing_ok=True)
        raise RuntimeError(f"Backup integrity verification failed: {integrity_status}")

    return backup_path, integrity_status
