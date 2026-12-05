import pytest
from fastapi.testclient import TestClient

def test_instrument_create_and_update(client: TestClient):
    # 1. Create instrument
    res = client.post("/api/v1/catalogs/instruments", json={
        "symbol": "XAUUSD",
        "category": "Commodities",
        "display_name": "Gold Spot",
        "description": "Gold vs US Dollar",
        "is_favorite": True,
        "is_active": True
    })
    assert res.status_code == 201
    data = res.json()
    assert data["symbol"] == "XAUUSD"
    assert data["category"] == "Commodities"
    assert data["is_favorite"] is True
    inst_id = data["id"]

    # 2. Update instrument
    res_up = client.put(f"/api/v1/catalogs/instruments/{inst_id}", json={
        "display_name": "Gold / USD Spot",
        "is_favorite": False
    })
    assert res_up.status_code == 200
    assert res_up.json()["display_name"] == "Gold / USD Spot"
    assert res_up.json()["is_favorite"] is False

def test_instrument_safe_delete_unused(client: TestClient):
    # 1. Create unused instrument
    res = client.post("/api/v1/catalogs/instruments", json={
        "symbol": "US30",
        "category": "Indices",
        "display_name": "Dow Jones 30"
    })
    assert res.status_code == 201
    inst_id = res.json()["id"]

    # 2. Check usage before deletion
    res_usage = client.get(f"/api/v1/catalogs/instruments/{inst_id}/usage")
    assert res_usage.status_code == 200
    usage_data = res_usage.json()
    assert usage_data["usage_count"] == 0
    assert usage_data["can_delete"] is True

    # 3. Delete unused instrument
    res_del = client.delete(f"/api/v1/catalogs/instruments/{inst_id}")
    assert res_del.status_code == 200
    assert res_del.json()["status"] == "success"

    # 4. Verify removal from catalog
    res_list = client.get("/api/v1/catalogs/instruments")
    assert res_list.status_code == 200
    assert not any(i["id"] == inst_id for i in res_list.json())

def test_instrument_delete_blocked_when_used_in_trades(client: TestClient):
    # 1. Create account
    r_acc = client.post("/api/v1/accounts", json={
        "name": "Live Account",
        "provider": "PropFirm",
        "account_type": "Live",
        "currency": "USD",
        "default_risk_pct": 1.0
    })
    assert r_acc.status_code == 201
    acc_id = r_acc.json()["id"]

    # 2. Create instrument
    res_inst = client.post("/api/v1/catalogs/instruments", json={
        "symbol": "GBPUSD",
        "category": "Forex",
        "display_name": "British Pound"
    })
    assert res_inst.status_code == 201
    inst_id = res_inst.json()["id"]

    # 3. Create a Trading Idea referencing this instrument
    r_idea = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-gbpusd-trade",
        "instrument": "GBPUSD",
        "title": "London Open Short",
        "status": "closed",
        "executions": [
            {
                "account_id": acc_id,
                "direction": "Short",
                "entry_date": "2026-10-18",
                "actual_risk_pct": 1.0,
                "realized_r": 1.5,
                "result": "Win"
            }
        ]
    })
    assert r_idea.status_code == 201
    idea_id = r_idea.json()["id"]

    # 4. Check usage
    res_usage = client.get(f"/api/v1/catalogs/instruments/{inst_id}/usage")
    assert res_usage.status_code == 200
    usage_data = res_usage.json()
    assert usage_data["usage_count"] == 1
    assert usage_data["can_delete"] is False

    # 5. Attempt physical delete -> MUST be rejected with 409 Conflict
    res_del = client.delete(f"/api/v1/catalogs/instruments/{inst_id}")
    assert res_del.status_code == 409
    err_detail = res_del.json()["detail"]
    assert "використовується у 1 угодах" in err_detail
    assert "архів" in err_detail

    # 6. Verify instrument is STILL in the catalog
    res_list = client.get("/api/v1/catalogs/instruments")
    assert any(i["id"] == inst_id for i in res_list.json())

    # 7. Verify historical Trading Idea is COMPLETELY untouched
    res_idea = client.get(f"/api/v1/journal/ideas/{idea_id}")
    assert res_idea.status_code == 200
    assert res_idea.json()["instrument"] == "GBPUSD"
    assert res_idea.json()["executions"][0]["result"] == "Win"

def test_archived_unused_instrument_can_be_deleted(client: TestClient):
    # 1. Create instrument and archive it
    res = client.post("/api/v1/catalogs/instruments", json={
        "symbol": "DXY",
        "category": "Indices",
        "is_active": False
    })
    assert res.status_code == 201
    inst_id = res.json()["id"]

    # 2. Check usage
    res_usage = client.get(f"/api/v1/catalogs/instruments/{inst_id}/usage")
    assert res_usage.status_code == 200
    assert res_usage.json()["can_delete"] is True

    # 3. Delete archived instrument without usage -> should succeed
    res_del = client.delete(f"/api/v1/catalogs/instruments/{inst_id}")
    assert res_del.status_code == 200

def test_delete_nonexistent_instrument(client: TestClient):
    res_usage = client.get("/api/v1/catalogs/instruments/99999/usage")
    assert res_usage.status_code == 404

    res_del = client.delete("/api/v1/catalogs/instruments/99999")
    assert res_del.status_code == 404
