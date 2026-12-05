import pytest
from starlette.testclient import TestClient

def test_w4_create_idea_with_playbook_fields(client: TestClient, isolated_env):
    """
    Test 1: Creating an idea with playbook example fields tied to a strategy.
    """
    # 1. Create a strategy
    strat_res = client.post("/api/v1/catalogs/strategies", json={
        "name": "ICT Silver Bullet",
        "description": "FVG framework during NY AM session",
        "target_markets": "Indices, Forex",
        "target_sessions": "New York AM",
        "timeframes": "15m, 5m, 1m"
    })
    assert strat_res.status_code == 201
    strat_id = strat_res.json()["id"]

    # 2. Create an account
    acc_res = client.post("/api/v1/accounts", json={
        "name": "Playbook Test Acc",
        "provider": "TopStep",
        "account_type": "Prop Challenge",
        "currency": "USD",
        "default_risk_pct": 1.0
    })
    assert acc_res.status_code == 201
    acc_id = acc_res.json()["id"]

    # 3. Create a Trading Idea marked as Playbook Example
    idea_res = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-playbook-idea-1",
        "instrument": "NQ",
        "strategy_id": strat_id,
        "strategy_version": "NY AM Breaker",
        "title": "Clean 10:00 AM Silver Bullet FVG",
        "is_playbook_example": True,
        "playbook_type": "reference_setup",
        "playbook_notes": "Ideal liquidity sweep with high-probability FVG fill",
        "executions": [
            {
                "account_id": acc_id,
                "direction": "Long",
                "entry_date": "2026-10-18",
                "entry_time": "10:05:00",
                "actual_risk_pct": 1.0,
                "realized_r": 3.0,
                "result": "Win"
            }
        ]
    })
    assert idea_res.status_code == 201
    idea_data = idea_res.json()
    idea_id = idea_data["id"]

    assert idea_data["is_playbook_example"] is True
    assert idea_data["playbook_type"] == "reference_setup"
    assert idea_data["playbook_notes"] == "Ideal liquidity sweep with high-probability FVG fill"

    # 4. Verify getTradeIdea returns playbook fields
    get_res = client.get(f"/api/v1/journal/ideas/{idea_id}")
    assert get_res.status_code == 200
    detail = get_res.json()
    assert detail["is_playbook_example"] is True
    assert detail["playbook_type"] == "reference_setup"
    assert detail["playbook_notes"] == "Ideal liquidity sweep with high-probability FVG fill"


def test_w4_playbook_requires_strategy_validation(client: TestClient, isolated_env):
    """
    Test 2: Marking an idea as a playbook example without a strategy must fail or reset.
    """
    res = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-playbook-no-strategy",
        "instrument": "EURUSD",
        "strategy_id": None,
        "is_playbook_example": True,
        "playbook_type": "reference_setup",
        "executions": []
    })
    assert res.status_code == 400
    assert "playbook" in res.json()["detail"].lower()


def test_w4_journal_list_filters_by_strategy_and_playbook(client: TestClient, isolated_env):
    """
    Test 3: Querying the Journal API with strategy_id, is_playbook_example, and playbook_type.
    """
    # 1. Create two strategies
    strat1 = client.post("/api/v1/catalogs/strategies", json={"name": "Morning Strategy"}).json()["id"]
    strat2 = client.post("/api/v1/catalogs/strategies", json={"name": "Evening Strategy"}).json()["id"]

    acc = client.post("/api/v1/accounts", json={
        "name": "Acc Filter Test", "provider": "FTMO", "account_type": "Prop Challenge",
        "currency": "USD", "default_risk_pct": 1.0
    }).json()["id"]

    # 2. Create Idea 1: strat1, reference_setup
    client.post("/api/v1/journal/ideas", json={
        "client_id": "idea-s1-ref",
        "instrument": "EURUSD",
        "strategy_id": strat1,
        "is_playbook_example": True,
        "playbook_type": "reference_setup",
        "playbook_notes": "Perfect textbook trade",
        "executions": [{"account_id": acc, "direction": "Long", "entry_date": "2026-10-18", "actual_risk_pct": 1.0, "realized_r": 2.5, "result": "Win"}]
    })

    # 3. Create Idea 2: strat1, learning_mistake
    client.post("/api/v1/journal/ideas", json={
        "client_id": "idea-s1-mistake",
        "instrument": "GBPUSD",
        "strategy_id": strat1,
        "is_playbook_example": True,
        "playbook_type": "learning_mistake",
        "playbook_notes": "Entered before session open",
        "executions": [{"account_id": acc, "direction": "Short", "entry_date": "2026-10-18", "actual_risk_pct": 1.0, "realized_r": -1.0, "result": "Lose"}]
    })

    # 4. Create Idea 3: strat1, NOT a playbook example
    client.post("/api/v1/journal/ideas", json={
        "client_id": "idea-s1-normal",
        "instrument": "USDJPY",
        "strategy_id": strat1,
        "is_playbook_example": False,
        "executions": [{"account_id": acc, "direction": "Long", "entry_date": "2026-10-18", "actual_risk_pct": 1.0, "realized_r": 1.0, "result": "Win"}]
    })

    # 5. Create Idea 4: strat2, reference_setup
    client.post("/api/v1/journal/ideas", json={
        "client_id": "idea-s2-ref",
        "instrument": "BTCUSDT",
        "strategy_id": strat2,
        "is_playbook_example": True,
        "playbook_type": "reference_setup",
        "executions": [{"account_id": acc, "direction": "Long", "entry_date": "2026-10-18", "actual_risk_pct": 1.0, "realized_r": 4.0, "result": "Win"}]
    })

    # Query 1: All playbook examples for strat1
    res1 = client.get(f"/api/v1/journal?strategy_id={strat1}&is_playbook_example=true").json()
    assert res1["total_count"] == 2
    types = [it["playbook_type"] for it in res1["items"]]
    assert "reference_setup" in types
    assert "learning_mistake" in types

    # Query 2: Filter by playbook_type = learning_mistake for strat1
    res2 = client.get(f"/api/v1/journal?strategy_id={strat1}&is_playbook_example=true&playbook_type=learning_mistake").json()
    assert res2["total_count"] == 1
    assert res2["items"][0]["instrument"] == "GBPUSD"
    assert res2["items"][0]["playbook_notes"] == "Entered before session open"

    # Query 3: Filter for strat2
    res3 = client.get(f"/api/v1/journal?strategy_id={strat2}&is_playbook_example=true").json()
    assert res3["total_count"] == 1
    assert res3["items"][0]["instrument"] == "BTCUSDT"


def test_w4_update_trade_idea_toggle_playbook(client: TestClient, isolated_env):
    """
    Test 4: Updating an existing trade idea to become/remove from a playbook example.
    """
    strat = client.post("/api/v1/catalogs/strategies", json={"name": "Scalping"}).json()["id"]
    acc = client.post("/api/v1/accounts", json={
        "name": "Acc W4", "provider": "FTMO", "account_type": "Prop Challenge",
        "currency": "USD", "default_risk_pct": 1.0
    }).json()["id"]

    create_res = client.post("/api/v1/journal/ideas", json={
        "client_id": "idea-toggle-test",
        "instrument": "XAUUSD",
        "strategy_id": strat,
        "executions": [{"account_id": acc, "direction": "Long", "entry_date": "2026-10-18", "actual_risk_pct": 1.0, "realized_r": 2.0, "result": "Win"}]
    }).json()
    idea_id = create_res["id"]

    # Initially not playbook
    assert create_res["is_playbook_example"] is False

    # 1. Add to playbook
    update_res = client.put(f"/api/v1/journal/ideas/{idea_id}", json={
        "is_playbook_example": True,
        "playbook_type": "special_case",
        "playbook_notes": "High volatility CPI release"
    })
    assert update_res.status_code == 200
    updated = update_res.json()
    assert updated["is_playbook_example"] is True
    assert updated["playbook_type"] == "special_case"
    assert updated["playbook_notes"] == "High volatility CPI release"

    # 2. Remove from playbook (simulate "Прибрати з Playbook" button)
    remove_res = client.put(f"/api/v1/journal/ideas/{idea_id}", json={
        "is_playbook_example": False
    })
    assert remove_res.status_code == 200
    removed = remove_res.json()
    assert removed["is_playbook_example"] is False
    # PnL / Executions / status must be completely untouched
    assert removed["executions"][0]["realized_r"] == 2.0
    assert removed["executions"][0]["result"] == "Win"

    # 3. Re-assign strategy to None resets playbook flag automatically
    client.put(f"/api/v1/journal/ideas/{idea_id}", json={
        "is_playbook_example": True,
        "playbook_type": "reference_setup"
    })
    unlink_res = client.put(f"/api/v1/journal/ideas/{idea_id}", json={
        "strategy_id": None
    })
    assert unlink_res.status_code == 200
    assert unlink_res.json()["is_playbook_example"] is False
