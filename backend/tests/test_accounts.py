def test_create_and_list_accounts(client):
    # 1. Create FTMO Account
    payload = {
        "name": "FTMO 100k",
        "provider": "FTMO",
        "account_type": "Prop Challenge",
        "initial_balance": 100000.0,
        "currency": "USD",
        "default_risk_pct": 0.5,
        "is_active": True
    }
    res = client.post("/api/v1/accounts", json=payload)
    assert res.status_code == 201
    data = res.json()
    assert data["id"] is not None
    assert data["name"] == "FTMO 100k"
    assert data["default_risk_pct"] == 0.5
    acc_id = data["id"]

    # 2. Get Single Account
    res = client.get(f"/api/v1/accounts/{acc_id}")
    assert res.status_code == 200
    assert res.json()["provider"] == "FTMO"

    # 3. Update Account
    res = client.put(f"/api/v1/accounts/{acc_id}", json={"default_risk_pct": 0.75, "is_active": False})
    assert res.status_code == 200
    assert res.json()["default_risk_pct"] == 0.75
    assert res.json()["is_active"] is False

    # 4. List Accounts with filter
    res = client.get("/api/v1/accounts?active_only=true")
    assert res.status_code == 200
    assert len(res.json()) == 0

    res = client.get("/api/v1/accounts")
    assert res.status_code == 200
    assert len(res.json()) == 1

    # 5. Restore Account
    res = client.put(f"/api/v1/accounts/{acc_id}", json={"is_active": True})
    assert res.status_code == 200
    assert res.json()["is_active"] is True

    # 6. Delete Account (without executions)
    res = client.delete(f"/api/v1/accounts/{acc_id}")
    assert res.status_code == 204

    res = client.get(f"/api/v1/accounts/{acc_id}")
    assert res.status_code == 404

def test_account_cannot_be_deleted_if_has_executions(client):
    # Create account
    res = client.post("/api/v1/accounts", json={
        "name": "Live Alpha",
        "provider": "Personal",
        "account_type": "Personal Live",
        "currency": "USD",
        "default_risk_pct": 1.0,
        "is_active": True
    })
    assert res.status_code == 201
    acc_id = res.json()["id"]

    # Create a trade with an execution on this account
    trade_payload = {
        "client_id": "test-uuid-acc-delete",
        "instrument": "EURUSD",
        "status": "closed",
        "factor_ids": [],
        "executions": [
            {
                "account_id": acc_id,
                "direction": "Long",
                "entry_date": "2026-03-01",
                "actual_risk_pct": 1.0,
                "result": "Win",
                "realized_r": 2.0,
                "exit_date": "2026-03-01"
            }
        ],
        "blocks": []
    }
    trade_res = client.post("/api/v1/journal/ideas", json=trade_payload)
    assert trade_res.status_code == 201

    # Attempt to delete account -> MUST fail with 400
    del_res = client.delete(f"/api/v1/accounts/{acc_id}")
    assert del_res.status_code == 400
    assert "associated executions" in del_res.json()["detail"]

    # Deleting 404 for non-existent account
    del_not_found = client.delete("/api/v1/accounts/999999")
    assert del_not_found.status_code == 404
