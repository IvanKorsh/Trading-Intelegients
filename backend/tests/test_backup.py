def test_sqlite_online_backup(client, isolated_env):
    # 1. Add some data
    client.post("/api/v1/accounts", json={
        "name": "Backup Test Acc", "provider": "FTMO", "account_type": "Demo",
        "currency": "USD", "default_risk_pct": 1.0
    })

    # 2. Trigger backup via API
    res = client.post("/api/v1/backups/create")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "success"
    assert data["integrity_check"] == "ok"
    assert data["size_bytes"] > 0
    archive_name = data.get("archive_filename") or data.get("filename")
    assert archive_name.startswith("trading_v2_comprehensive_") or archive_name.startswith("trading_v2_backup_")
    assert data["filename"] == archive_name

    # 3. List backups
    res = client.get("/api/v1/backups")
    assert res.status_code == 200
    backups = res.json()
    assert len(backups) >= 1
    assert backups[0]["filename"] == archive_name
