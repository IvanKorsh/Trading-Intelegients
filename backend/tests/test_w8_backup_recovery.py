import pytest
import sqlite3
import zipfile
import json
import shutil
from pathlib import Path

from fastapi.testclient import TestClient
from backend.main import app
from backend.config import settings
from backend.services.backup_service import (
    create_comprehensive_backup,
    list_all_backups,
    preview_restore,
    execute_restore,
    check_sqlite_integrity,
    get_alembic_revision,
    get_database_stats,
    update_backup_policy,
    get_backup_policy,
    apply_rotation_policy,
)

client = TestClient(app)

@pytest.fixture
def isolated_backup_env(tmp_path, monkeypatch):
    test_db = tmp_path / "test_main.db"
    test_backups = tmp_path / "backups"
    test_attachments = tmp_path / "attachments"
    test_data = tmp_path / "data"

    test_backups.mkdir(parents=True, exist_ok=True)
    test_attachments.mkdir(parents=True, exist_ok=True)
    test_data.mkdir(parents=True, exist_ok=True)

    # Initialize a clean test SQLite database with alembic_version and sample tables
    conn = sqlite3.connect(str(test_db))
    cur = conn.cursor()
    cur.execute("PRAGMA journal_mode=WAL;")
    cur.execute("CREATE TABLE alembic_version (version_num VARCHAR(32) NOT NULL, PRIMARY KEY (version_num));")
    cur.execute("INSERT INTO alembic_version VALUES ('w7_historical_import_001');")
    cur.execute("CREATE TABLE trading_ideas (id INTEGER PRIMARY KEY, title TEXT);")
    cur.execute("CREATE TABLE executions (id INTEGER PRIMARY KEY, idea_id INTEGER, result TEXT);")
    cur.execute("CREATE TABLE attachments (id INTEGER PRIMARY KEY, filename TEXT);")
    cur.execute("CREATE TABLE accounts (id INTEGER PRIMARY KEY, name TEXT);")
    cur.execute("CREATE TABLE strategies (id INTEGER PRIMARY KEY, name TEXT);")

    cur.execute("INSERT INTO trading_ideas VALUES (1, 'EURUSD Test Idea'), (2, 'GBPUSD Test Idea');")
    cur.execute("INSERT INTO executions VALUES (1, 1, 'Win'), (2, 2, 'BE');")
    cur.execute("INSERT INTO accounts VALUES (1, 'Demo Account');")
    cur.execute("INSERT INTO strategies VALUES (1, 'Silver Bullet');")
    conn.commit()
    conn.close()

    # Create dummy attachment file
    att_file = test_attachments / "chart1.png"
    att_file.write_bytes(b"\x89PNG\r\n\x1a\nFakePngDataForTesting12345")

    monkeypatch.setattr(settings, "DB_PATH", test_db)
    monkeypatch.setattr(settings, "BACKUPS_DIR", test_backups)
    monkeypatch.setattr(settings, "ATTACHMENTS_DIR", test_attachments)
    monkeypatch.setattr(settings, "DATA_DIR", test_data)

    yield {
        "db": test_db,
        "backups": test_backups,
        "attachments": test_attachments,
        "data": test_data,
        "sample_att": att_file
    }

def test_create_and_validate_comprehensive_backup(isolated_backup_env):
    res = create_comprehensive_backup(note="Unit test backup")
    assert res["status"] == "success"
    assert res["alembic_revision"] == "w7_historical_import_001"
    assert res["integrity_check"] == "ok"
    assert res["database_stats"]["trading_ideas"] == 2
    assert res["attachments_count"] == 1

    archive_path = Path(res["archive_path"])
    assert archive_path.exists()

    # Verify contents of the ZIP
    with zipfile.ZipFile(archive_path, "r") as zf:
        namelist = zf.namelist()
        assert "manifest.json" in namelist
        assert "database/trading_v2.db" in namelist
        assert "attachments/chart1.png" in namelist

        manifest = json.loads(zf.read("manifest.json").decode("utf-8"))
        assert manifest["alembic_revision"] == "w7_historical_import_001"
        assert manifest["database_stats"]["trading_ideas"] == 2
        assert "database/trading_v2.db" in manifest["files"]
        assert "attachments/chart1.png" in manifest["files"]

def test_backup_modify_restore_cycle(isolated_backup_env):
    env = isolated_backup_env
    # 1. Create backup of initial state (2 ideas)
    b_res = create_comprehensive_backup(note="Pre-mutation backup")
    filename = b_res["archive_filename"]

    # 2. Mutate active database (add 3rd idea, delete 1st idea, delete attachment)
    conn = sqlite3.connect(str(env["db"]))
    cur = conn.cursor()
    cur.execute("DELETE FROM trading_ideas WHERE id = 1;")
    cur.execute("INSERT INTO trading_ideas VALUES (3, 'Mutated Idea 3');")
    conn.commit()
    conn.close()

    env["sample_att"].unlink()
    assert not env["sample_att"].exists()

    stats_mutated = get_database_stats(env["db"])
    assert stats_mutated["trading_ideas"] == 2

    # 3. Preview restore
    preview = preview_restore(filename, env["db"])
    assert preview["is_valid"] is True
    assert preview["schema_compatible"] is True
    assert preview["backup_stats"]["trading_ideas"] == 2
    assert preview["attachments_in_backup"] == 1

    # 4. Execute restore
    restore_res = execute_restore(filename, target_db=env["db"], allow_production_override=True)
    assert restore_res["status"] == "success"
    assert restore_res["restored_stats"]["trading_ideas"] == 2
    assert restore_res["restored_attachments_count"] == 1

    # 5. Verify restored database records and attachments
    conn = sqlite3.connect(str(env["db"]))
    cur = conn.cursor()
    cur.execute("SELECT id, title FROM trading_ideas ORDER BY id;")
    rows = cur.fetchall()
    conn.close()

    assert rows == [(1, 'EURUSD Test Idea'), (2, 'GBPUSD Test Idea')]
    assert env["sample_att"].exists()
    assert env["sample_att"].read_bytes() == b"\x89PNG\r\n\x1a\nFakePngDataForTesting12345"

def test_corrupted_backup_fails_preview_and_restore(isolated_backup_env):
    env = isolated_backup_env
    b_res = create_comprehensive_backup(note="To be corrupted")
    filename = b_res["archive_filename"]
    archive_path = Path(b_res["archive_path"])

    # Corrupt the ZIP archive
    with open(archive_path, "r+b") as f:
        f.seek(50)
        f.write(b"CORRUPTED_GARBAGE_PAYLOAD")

    with pytest.raises(Exception):
        preview_restore(filename, env["db"])

    with pytest.raises(Exception):
        execute_restore(filename, target_db=env["db"], allow_production_override=True)

def test_checksum_mismatch_detected(isolated_backup_env, tmp_path):
    env = isolated_backup_env
    b_res = create_comprehensive_backup(note="Checksum test")
    filename = b_res["archive_filename"]
    orig_path = Path(b_res["archive_path"])

    # Tamper with the internal DB inside ZIP without updating manifest
    tampered_zip = env["backups"] / "tampered.zip"
    with zipfile.ZipFile(orig_path, "r") as zf_in, zipfile.ZipFile(tampered_zip, "w") as zf_out:
        for item in zf_in.infolist():
            content = zf_in.read(item.filename)
            if item.filename == "database/trading_v2.db":
                content = content + b"_tampered_extra_bytes"
            zf_out.writestr(item, content)

    with pytest.raises(ValueError) as exc:
        preview_restore("tampered.zip", env["db"])
    assert "Checksum mismatch" in str(exc.value)

def test_restore_creates_safety_backup_and_handles_rollback(isolated_backup_env):
    env = isolated_backup_env
    b_res = create_comprehensive_backup(note="Safety test")
    filename = b_res["archive_filename"]

    # Execute restore
    res = execute_restore(filename, target_db=env["db"], allow_production_override=True)
    safety_path = Path(res["safety_backup_created"])
    assert safety_path.exists()
    assert "safety_pre_restore_" in safety_path.name

    # Check integrity of the safety backup
    is_ok, status, _ = check_sqlite_integrity(safety_path)
    assert is_ok is True
    assert status == "ok"

def test_backup_rotation_policy(isolated_backup_env):
    env = isolated_backup_env
    # Set max 2 backups and enable rotation
    update_backup_policy(max_backups=2, auto_rotation_enabled=True)
    policy = get_backup_policy()
    assert policy["max_backups"] == 2
    assert policy["auto_rotation_enabled"] is True

    # Create 3 backups
    b1 = create_comprehensive_backup(note="b1")
    b2 = create_comprehensive_backup(note="b2")
    b3 = create_comprehensive_backup(note="b3")

    backups = list_all_backups()
    # Rotation policy should have retained at most 2
    assert len([b for b in backups if "trading_v2_comprehensive_" in b["filename"]]) <= 2

def test_api_endpoints(isolated_backup_env):
    # 1. Trigger backup via API
    create_resp = client.post("/api/v1/backups/create", json={"include_attachments": True, "note": "API test"})
    assert create_resp.status_code == 200
    data = create_resp.json()
    filename = data["archive_filename"]

    # 2. List backups via API
    list_resp = client.get("/api/v1/backups")
    assert list_resp.status_code == 200
    all_backups = list_resp.json()
    assert any(b["filename"] == filename for b in all_backups)

    # 3. Policy endpoints
    pol_resp = client.get("/api/v1/backups/policy")
    assert pol_resp.status_code == 200
    pol_post = client.post("/api/v1/backups/policy", json={"max_backups": 15, "auto_rotation_enabled": False})
    assert pol_post.status_code == 200
    assert pol_post.json()["max_backups"] == 15

    # 4. Preview endpoint
    prev_resp = client.get(f"/api/v1/backups/preview/{filename}")
    assert prev_resp.status_code == 200
    assert prev_resp.json()["is_valid"] is True
