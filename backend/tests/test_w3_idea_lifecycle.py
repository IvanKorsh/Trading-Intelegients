import pytest
from datetime import date
from starlette.testclient import TestClient

def test_w3_lifecycle_planned_idea_zero_executions(client: TestClient, isolated_env):
    """
    Test 1: Planned Idea
    An idea with 0 executions must have status 'planned' in the Journal.
    """
    res = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-planned-idea-1",
        "instrument": "EURUSD",
        "title": "Planned Breakout Setup",
        "status": "open",
        "executions": []
    })
    assert res.status_code == 201
    idea_id = res.json()["id"]

    # Retrieve journal
    j_res = client.get("/api/v1/journal").json()
    item = next(it for it in j_res["items"] if it["idea_id"] == idea_id)
    assert item["status"] == "planned"
    assert item["executions_count"] == 0
    assert item["result"] == "Planned"


def test_w3_lifecycle_in_progress_single_open(client: TestClient, isolated_env):
    """
    Test 2: In Progress Idea (Single Execution)
    An idea with 1 Open execution must have status 'in_progress'.
    """
    acc_res = client.post("/api/v1/accounts", json={
        "name": "Live Acc W3", "provider": "FTMO", "account_type": "Prop Challenge",
        "currency": "USD", "default_risk_pct": 1.0
    }).json()
    acc_id = acc_res["id"]

    res = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-in-progress-1",
        "instrument": "GBPUSD",
        "title": "Active Trade",
        "status": "open",
        "executions": [
            {
                "account_id": acc_id,
                "direction": "Long",
                "entry_date": "2026-10-18",
                "entry_time": "08:30:00",
                "actual_risk_pct": 1.0,
                "result": "Open"
            }
        ]
    })
    assert res.status_code == 201
    idea_id = res.json()["id"]

    j_res = client.get("/api/v1/journal").json()
    item = next(it for it in j_res["items"] if it["idea_id"] == idea_id)
    assert item["status"] == "in_progress"
    assert item["result"] == "Open"


def test_w3_lifecycle_in_progress_multi_execution_not_mixed(client: TestClient, isolated_env):
    """
    Test 3: In Progress with partial closed execution.
    An idea with Execution 1 = Win (+2.0R) and Execution 2 = Open
    MUST have lifecycle status 'in_progress', NEVER 'mixed'.
    """
    acc1 = client.post("/api/v1/accounts", json={
        "name": "Acc 1", "provider": "FTMO", "account_type": "Live",
        "currency": "USD", "default_risk_pct": 1.0
    }).json()["id"]
    acc2 = client.post("/api/v1/accounts", json={
        "name": "Acc 2", "provider": "Bybit", "account_type": "Live",
        "currency": "USD", "default_risk_pct": 1.0
    }).json()["id"]

    res = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-multi-in-progress",
        "instrument": "BTCUSDT",
        "title": "Swing Breakout Multi-Account",
        "status": "open",
        "executions": [
            {
                "account_id": acc1,
                "direction": "Long",
                "entry_date": "2026-10-18",
                "entry_time": "09:00:00",
                "actual_risk_pct": 1.0,
                "realized_r": 2.0,
                "result": "Win"
            },
            {
                "account_id": acc2,
                "direction": "Long",
                "entry_date": "2026-10-18",
                "entry_time": "09:00:00",
                "actual_risk_pct": 1.0,
                "result": "Open"
            }
        ]
    })
    assert res.status_code == 201
    idea_id = res.json()["id"]

    j_res = client.get("/api/v1/journal").json()
    item = next(it for it in j_res["items"] if it["idea_id"] == idea_id)
    
    # Must NOT be mixed
    assert item["status"] != "mixed"
    assert item["status"] == "in_progress"
    assert item["executions_count"] == 2
    assert len(item["executions"]) == 2
    assert {e["result"] for e in item["executions"]} == {"Win", "Open"}


def test_w3_lifecycle_closed_multi_execution_differing_results_not_mixed(client: TestClient, isolated_env):
    """
    Test 4: Closed Idea with differing execution outcomes.
    Account 1: Win (+2.5R)
    Account 2: Lose (-1.0R)
    Lifecycle status MUST be 'closed', NEVER 'mixed'. Individual outcomes are retained.
    """
    acc1 = client.post("/api/v1/accounts", json={
        "name": "Prop Alpha", "provider": "FTMO", "account_type": "Prop Challenge",
        "currency": "USD", "default_risk_pct": 1.0
    }).json()["id"]
    acc2 = client.post("/api/v1/accounts", json={
        "name": "Prop Beta", "provider": "MFF", "account_type": "Prop Challenge",
        "currency": "USD", "default_risk_pct": 1.0
    }).json()["id"]

    res = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-differing-closed-outcomes",
        "instrument": "NAS100",
        "title": "US Open Opening Range Break",
        "status": "closed",
        "executions": [
            {
                "account_id": acc1,
                "direction": "Short",
                "entry_date": "2026-10-17",
                "actual_risk_pct": 1.0,
                "realized_r": 2.5,
                "result": "Win"
            },
            {
                "account_id": acc2,
                "direction": "Short",
                "entry_date": "2026-10-17",
                "actual_risk_pct": 1.0,
                "realized_r": -1.0,
                "result": "Lose"
            }
        ]
    })
    assert res.status_code == 201
    idea_id = res.json()["id"]

    j_res = client.get("/api/v1/journal").json()
    item = next(it for it in j_res["items"] if it["idea_id"] == idea_id)

    # Must be closed, NEVER mixed
    assert item["status"] != "mixed"
    assert item["status"] == "closed"
    assert len(item["executions"]) == 2
    ex_results = {e["account_id"]: (e["result"], e["realized_r"]) for e in item["executions"]}
    assert ex_results[acc1] == ("Win", 2.5)
    assert ex_results[acc2] == ("Lose", -1.0)


def test_w3_lifecycle_explicit_missed_idea(client: TestClient, isolated_env):
    """
    Test 5: Explicit Missed Idea.
    Idea marked as missed with no executions or all missed executions must be 'missed'.
    """
    res = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-missed-idea-1",
        "instrument": "USDJPY",
        "title": "CPI Missed Spike",
        "status": "missed",
        "executions": []
    })
    assert res.status_code == 201
    idea_id = res.json()["id"]

    j_res = client.get("/api/v1/journal").json()
    item = next(it for it in j_res["items"] if it["idea_id"] == idea_id)
    assert item["status"] == "missed"
    assert item["result"] == "Missed"


def test_w3_financial_semantics_null_vs_zero_r(client: TestClient, isolated_env):
    """
    Test 6: Financial semantics: NULL R vs 0.00 R.
    - BE trade has realized_r = 0.00 (not NULL).
    - Incomplete closed trade has realized_r = None (NULL).
    - Null R trades must NOT be coerced to 0.00, and must increment null_r_count.
    """
    acc_id = client.post("/api/v1/accounts", json={
        "name": "Semantics Acc", "provider": "Test", "account_type": "Live",
        "currency": "USD", "default_risk_pct": 1.0
    }).json()["id"]

    # 1. BE trade with explicit 0.00 R
    client.post("/api/v1/journal/ideas", json={
        "client_id": "test-be-zero-r",
        "instrument": "XAUUSD",
        "status": "closed",
        "executions": [
            {
                "account_id": acc_id,
                "direction": "Long",
                "entry_date": "2026-10-15",
                "actual_risk_pct": 1.0,
                "realized_r": 0.0,
                "result": "BE"
            }
        ]
    })

    # 2. Closed trade with NULL R (realized_r omitted)
    client.post("/api/v1/journal/ideas", json={
        "client_id": "test-null-r-trade",
        "instrument": "XAUUSD",
        "status": "closed",
        "executions": [
            {
                "account_id": acc_id,
                "direction": "Long",
                "entry_date": "2026-10-15",
                "actual_risk_pct": 1.0,
                "realized_r": None,
                "result": "Win"
            }
        ]
    })

    j_res = client.get("/api/v1/journal").json()
    summary = j_res["summary"]
    
    # Verify BE is counted
    assert summary["be_count"] == 1
    # Verify NULL R is counted in null_r_count and NOT in expectancy sum_r
    assert summary["null_r_count"] == 1
    # Net R only includes valid numeric R (0.00)
    assert summary["net_r"] == 0.0


def test_w3_division_by_zero_protection_small_samples(client: TestClient, isolated_env):
    """
    Test 7: Division by zero protection.
    Empty database or N=0/1/2 samples should return None for rates/expectancy, not crash.
    """
    from backend.services.analytics.metrics_engine import calculate_core_financial_metrics

    # Case N=0: Empty list
    res_0 = calculate_core_financial_metrics([])
    assert res_0["winrate"] is None
    assert res_0["expectancy"] is None
    assert res_0["profit_factor"] is None
    assert res_0["profit_factor_status"] == "no_data"

    # Case N=1: Single BE trade (wins=0, losses=0, decided=0)
    res_1 = calculate_core_financial_metrics([
        {"realized_r": 0.0, "result": "BE", "actual_risk_pct": 1.0}
    ])
    assert res_1["winrate"] is None  # decided_count = 0
    assert res_1["expectancy"] == 0.0
    assert res_1["be_rate"] == 100.0

    # Case N=1: Single trade with NULL R
    res_null = calculate_core_financial_metrics([
        {"realized_r": None, "result": "Win", "actual_risk_pct": 1.0}
    ])
    assert res_null["winrate"] is None
    assert res_null["expectancy"] is None
