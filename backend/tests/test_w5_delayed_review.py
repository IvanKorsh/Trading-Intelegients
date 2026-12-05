import pytest
from datetime import datetime, date, time, timedelta, timezone
import zoneinfo
from starlette.testclient import TestClient

from backend.services.delayed_review_service import (
    calculate_exit_datetime_utc,
    check_execution_eligibility,
)
from backend.models.trade import Execution

def test_168h_boundary_and_date_only_calculation():
    """
    Unit test for exact 168h calculation and date-only fallback.
    """
    # 1. Precise time execution: 2026-10-01 10:00:00 Kyiv (+03:00) -> 07:00:00 UTC
    ex_precise = Execution(
        id=1,
        exit_date=date(2026, 10, 1),
        exit_time="10:00:00",
        timezone="Europe/Kyiv",
        result="Win",
    )
    exit_utc, err = calculate_exit_datetime_utc(ex_precise)
    assert err is None
    assert exit_utc == datetime(2026, 10, 1, 7, 0, 0, tzinfo=timezone.utc)

    # 167h 59m later:
    t_167h59m = exit_utc + timedelta(hours=167, minutes=59)
    res_locked = check_execution_eligibility(ex_precise, now_utc=t_167h59m)
    assert res_locked["status"] == "upcoming"
    assert res_locked["is_eligible"] is False

    # 168h 00m later:
    t_168h = exit_utc + timedelta(hours=168)
    res_eligible = check_execution_eligibility(ex_precise, now_utc=t_168h)
    assert res_eligible["status"] == "available"
    assert res_eligible["is_eligible"] is True

    # 2. Legacy / Date-only execution: exit_time is None
    # Conservative fallback is 23:59:59 Kyiv (+03:00) -> 20:59:59 UTC
    ex_date_only = Execution(
        id=2,
        exit_date=date(2026, 10, 1),
        exit_time=None,
        timezone="Europe/Kyiv",
        result="Lose",
    )
    exit_date_utc, err2 = calculate_exit_datetime_utc(ex_date_only)
    assert err2 is None
    assert exit_date_utc == datetime(2026, 10, 1, 20, 59, 59, tzinfo=timezone.utc)

    # At 7 days + 00:00:00 on the 7th day, it is NOT yet eligible:
    midday_day7 = datetime(2026, 10, 8, 12, 0, 0, tzinfo=timezone.utc)
    res_date_mid = check_execution_eligibility(ex_date_only, now_utc=midday_day7)
    assert res_date_mid["status"] == "upcoming"

    # Eligible only at 2026-10-08 20:59:59 UTC
    eligible_date_utc = exit_date_utc + timedelta(hours=168)
    res_date_ok = check_execution_eligibility(ex_date_only, now_utc=eligible_date_utc)
    assert res_date_ok["status"] == "available"
    assert res_date_ok["is_eligible"] is True

    # 3. Unresolved exit date: exit_date is None
    ex_unresolved = Execution(
        id=3,
        exit_date=None,
        exit_time=None,
        timezone="Europe/Kyiv",
        result="Win",
    )
    res_unresolved = check_execution_eligibility(ex_unresolved, now_utc=datetime.now(timezone.utc))
    assert res_unresolved["status"] == "unresolved"
    assert res_unresolved["is_eligible"] is False

    # 4. Open execution
    ex_open = Execution(
        id=4,
        exit_date=date(2026, 10, 1),
        exit_time="10:00:00",
        timezone="Europe/Kyiv",
        result="Open",
    )
    res_open = check_execution_eligibility(ex_open, now_utc=datetime.now(timezone.utc))
    assert res_open["status"] == "open"
    assert res_open["is_eligible"] is False

def test_w5_api_workflow_and_financial_immutability(client: TestClient, isolated_env):
    """
    Integration test for Delayed Review API:
    - Queue metrics
    - Random candidate draw with context
    - Review submission
    - Immutability of execution financial fields
    - Duplicate submission rejection (409)
    - Review history retrieval
    """
    # 1. Setup account and strategy
    strat_res = client.post("/api/v1/catalogs/strategies", json={
        "name": "London Breakout",
        "description": "Liquidity run during London open"
    })
    assert strat_res.status_code == 201
    strat_id = strat_res.json()["id"]

    acc_res = client.post("/api/v1/accounts", json={
        "name": "Evaluation 100k",
        "provider": "FTMO",
        "account_type": "Prop Challenge",
        "currency": "USD",
        "default_risk_pct": 1.0
    })
    assert acc_res.status_code == 201
    acc_id = acc_res.json()["id"]

    # 2. Create ideas:
    # Idea A: Closed 10 days ago (Eligible / Available)
    ten_days_ago = (datetime.now(timezone.utc) - timedelta(days=10)).date().isoformat()
    idea_a_res = client.post("/api/v1/journal/ideas", json={
        "client_id": "w5-idea-eligible",
        "instrument": "EURUSD",
        "strategy_id": strat_id,
        "title": "Clean London Reversal",
        "executions": [
            {
                "account_id": acc_id,
                "direction": "Long",
                "entry_date": ten_days_ago,
                "entry_time": "09:00:00",
                "exit_date": ten_days_ago,
                "exit_time": "11:30:00",
                "timezone": "Europe/Kyiv",
                "actual_risk_pct": 1.0,
                "realized_r": 2.5,
                "result": "Win"
            }
        ]
    })
    assert idea_a_res.status_code == 201
    ex_a_id = idea_a_res.json()["executions"][0]["id"]

    # Idea B: Closed 2 days ago (Upcoming / Locked)
    two_days_ago = (datetime.now(timezone.utc) - timedelta(days=2)).date().isoformat()
    idea_b_res = client.post("/api/v1/journal/ideas", json={
        "client_id": "w5-idea-upcoming",
        "instrument": "GBPUSD",
        "strategy_id": strat_id,
        "title": "Recent London Session",
        "executions": [
            {
                "account_id": acc_id,
                "direction": "Short",
                "entry_date": two_days_ago,
                "entry_time": "10:00:00",
                "exit_date": two_days_ago,
                "exit_time": "12:00:00",
                "timezone": "Europe/Kyiv",
                "actual_risk_pct": 0.5,
                "realized_r": -1.0,
                "result": "Lose"
            }
        ]
    })
    assert idea_b_res.status_code == 201

    # Idea C: Open trade (Excluded)
    idea_c_res = client.post("/api/v1/journal/ideas", json={
        "client_id": "w5-idea-open",
        "instrument": "NQ",
        "strategy_id": strat_id,
        "title": "Running Trade",
        "executions": [
            {
                "account_id": acc_id,
                "direction": "Long",
                "entry_date": ten_days_ago,
                "entry_time": "15:30:00",
                "actual_risk_pct": 1.0,
                "result": "Open"
            }
        ]
    })
    assert idea_c_res.status_code == 201

    # 3. Check Queue Metrics
    qm_res = client.get("/api/v1/delayed-review/queue-metrics")
    assert qm_res.status_code == 200
    metrics = qm_res.json()
    assert metrics["available_count"] == 1
    assert metrics["upcoming_count"] == 1
    assert metrics["unresolved_count"] == 0
    assert metrics["completed_count"] == 0

    # 4. Draw Random Candidate
    rand_res = client.get("/api/v1/delayed-review/random")
    assert rand_res.status_code == 200
    candidate = rand_res.json()
    assert candidate is not None
    assert candidate["execution_id"] == ex_a_id
    assert candidate["instrument"] == "EURUSD"
    assert candidate["strategy_name"] == "London Breakout"
    assert candidate["hours_since_exit"] >= 168.0

    # Test candidate by ID
    cand_by_id = client.get(f"/api/v1/delayed-review/candidate/{ex_a_id}")
    assert cand_by_id.status_code == 200
    assert cand_by_id.json()["execution_id"] == ex_a_id

    # 5. Submit Delayed Review (with blind mode used)
    submit_res = client.post("/api/v1/delayed-review", json={
        "execution_id": ex_a_id,
        "blind_mode_used": True,
        "entry_rating": 4,
        "discipline_rating": 5,
        "management_rating": 4,
        "psychology_rating": 4,
        "exit_rating": 5,
        "key_takeaway": "Waited patiently for liquidity sweep; good execution.",
        "action_items": "Maintain discipline on runner position.",
        "answers": "{\"emotions\": \"calm\", \"mistakes\": \"none\"}"
    })
    assert submit_res.status_code == 200
    rev_data = submit_res.json()
    assert rev_data["status"] == "completed"
    assert rev_data["blind_mode_used"] is True
    assert rev_data["entry_rating"] == 4
    rev_id = rev_data["id"]

    # 6. Verify Execution Financial Immutability
    # Fetch idea from journal and verify original fields are untouched
    idea_check = client.get(f"/api/v1/journal/ideas/{idea_a_res.json()['id']}")
    assert idea_check.status_code == 200
    ex_check = idea_check.json()["executions"][0]
    assert ex_check["realized_r"] == 2.5
    assert ex_check["actual_risk_pct"] == 1.0
    assert ex_check["result"] == "Win"

    # 7. Verify Queue Metrics Updated
    qm_res2 = client.get("/api/v1/delayed-review/queue-metrics")
    assert qm_res2.status_code == 200
    m2 = qm_res2.json()
    assert m2["available_count"] == 0
    assert m2["upcoming_count"] == 1
    assert m2["completed_count"] == 1

    # Random candidate should now return None (no more available)
    rand_empty = client.get("/api/v1/delayed-review/random")
    assert rand_empty.status_code == 200
    assert rand_empty.json() is None

    # 8. Duplicate Submission Prevention
    dup_res = client.post("/api/v1/delayed-review", json={
        "execution_id": ex_a_id,
        "entry_rating": 3
    })
    assert dup_res.status_code == 409

    # 9. History Retrieval
    hist_res = client.get("/api/v1/delayed-review/history")
    assert hist_res.status_code == 200
    hist = hist_res.json()
    assert len(hist) == 1
    assert hist[0]["execution_id"] == ex_a_id
    assert hist[0]["instrument"] == "EURUSD"
    assert hist[0]["blind_mode_used"] is True
    assert hist[0]["key_takeaway"] == "Waited patiently for liquidity sweep; good execution."

    # 10. Review Detail Retrieval
    detail_res = client.get(f"/api/v1/delayed-review/{rev_id}")
    assert detail_res.status_code == 200
    det = detail_res.json()
    assert det["review"]["id"] == rev_id
    assert det["execution"]["id"] == ex_a_id
    assert det["instrument"] == "EURUSD"
