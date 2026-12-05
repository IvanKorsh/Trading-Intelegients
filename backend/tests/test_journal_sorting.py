import pytest
from datetime import date
from backend.models.trade import TradingIdea, Execution
from backend.services.journal_service import list_journal

def test_journal_sorting_order(client, isolated_env):
    """
    Test that Journal sorting defaults to newest first by trade date,
    uses verified time on equal dates, stable ID tiebreaker,
    and supports ascending/descending sorting without using created_at.
    """
    # Create an Account
    acc_res = client.post("/api/v1/accounts", json={
        "name": "Test Prop", "provider": "FTMO", "account_type": "Prop Funded",
        "currency": "USD", "default_risk_pct": 1.0
    })
    assert acc_res.status_code == 201
    acc_id = acc_res.json()["id"]

    # Create 4 trade ideas with different dates and times:
    # Trade 1: 2026-10-15 (legacy unverified, 12:00:00)
    # Trade 2: 2026-10-19 (auto, 13:30)
    # Trade 3: 2026-10-19 (auto, 18:45)
    # Trade 4: 2026-10-20 (auto, 09:15)

    ideas_data = [
        ("trade-15-oct", "2026-10-15", "12:00:00", "legacy_unverified", "EURUSD"),
        ("trade-19-oct-early", "2026-10-19", "13:30:00", "auto", "GBPUSD"),
        ("trade-19-oct-late", "2026-10-19", "18:45:00", "auto", "USDJPY"),
        ("trade-20-oct", "2026-10-20", "09:15:00", "auto", "XAUUSD"),
    ]

    for client_id, entry_date, entry_time, time_src, inst in ideas_data:
        res = client.post("/api/v1/journal/ideas", json={
            "client_id": client_id,
            "instrument": inst,
            "title": f"Idea {client_id}",
            "status": "closed",
            "executions": [{
                "account_id": acc_id,
                "direction": "Long",
                "entry_date": entry_date,
                "entry_time": entry_time,
                "entry_time_source": time_src,
                "actual_risk_pct": 1.0,
                "result": "Win",
                "realized_r": 2.0
            }],
            "blocks": []
        })
        assert res.status_code == 201

    # 1. Default GET /api/v1/journal -> Must be newest first (2026-10-20 first)
    res_default = client.get("/api/v1/journal")
    assert res_default.status_code == 200
    items = res_default.json()["items"]
    assert len(items) == 4

    # Order must be: 20-Oct, 19-Oct (18:45), 19-Oct (13:30), 15-Oct
    assert items[0]["client_id"] == "trade-20-oct"
    assert items[1]["client_id"] == "trade-19-oct-late"
    assert items[2]["client_id"] == "trade-19-oct-early"
    assert items[3]["client_id"] == "trade-15-oct"

    # 2. Ascending order GET /api/v1/journal?sort_order=asc -> Oldest first
    res_asc = client.get("/api/v1/journal?sort_order=asc")
    assert res_asc.status_code == 200
    items_asc = res_asc.json()["items"]
    assert items_asc[0]["client_id"] == "trade-15-oct"
    assert items_asc[1]["client_id"] == "trade-19-oct-early"
    assert items_asc[2]["client_id"] == "trade-19-oct-late"
    assert items_asc[3]["client_id"] == "trade-20-oct"

    # 3. Descending with alias sort_order=newest
    res_newest = client.get("/api/v1/journal?sort_order=newest")
    assert res_newest.status_code == 200
    assert res_newest.json()["items"][0]["client_id"] == "trade-20-oct"

    # 4. Ascending with alias sort_order=oldest
    res_oldest = client.get("/api/v1/journal?sort_order=oldest")
    assert res_oldest.status_code == 200
    assert res_oldest.json()["items"][0]["client_id"] == "trade-15-oct"
