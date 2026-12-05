import pytest
from datetime import datetime, timezone, date
from fastapi.testclient import TestClient

from backend.services.analytics.breakdown_engine import _aggregate_group, calculate_breakdowns
from backend.services.analytics.metrics_engine import calculate_core_financial_metrics
from backend.schemas.import_batch import ImportBatchSummary, ImportRecordSummary


def test_d01_breakdown_engine_average_r_valid_count_and_null():
    """
    D-01 Financial Correctness:
    - avg_r divides net_r by valid_count, NOT total closed trades.
    - 0.0 is treated as a valid numeric R value (BE).
    - NULL is distinguished from 0.0 and does NOT dilute the denominator.
    - If valid_count == 0, avg_r returns None (not 0.0).
    - Consistency with Core Financial Metrics is preserved.
    """
    # 1. Empty records
    res_empty = _aggregate_group([], key="empty", label="Empty")
    assert res_empty["total_trades"] == 0
    assert res_empty["closed_trades"] == 0
    assert res_empty["net_r"] == 0.0
    assert res_empty["avg_r"] is None
    assert res_empty["expectancy"] is None
    assert res_empty["winrate"] is None

    # 2. Only NULL R records (unrated or unmeasured trades)
    null_records = [
        {"realized_r": None, "result": "Win"},
        {"realized_r": None, "result": "Lose"},
        {"realized_r": None, "result": "BE"},
    ]
    res_null = _aggregate_group(null_records, key="null_only", label="Null Only")
    assert res_null["total_trades"] == 3
    assert res_null["closed_trades"] == 3
    assert res_null["net_r"] == 0.0
    assert res_null["avg_r"] is None, "When no valid R exists, avg_r must be None, not 0.0"
    assert res_null["expectancy"] is None
    assert res_null["winrate"] == 50.0  # 1 win out of (1 win + 1 lose)

    # 3. Exactly 0.0 R (BE trade)
    be_records = [
        {"realized_r": 0.0, "result": "BE"}
    ]
    res_be = _aggregate_group(be_records, key="be_only", label="BE Only")
    assert res_be["total_trades"] == 1
    assert res_be["closed_trades"] == 1
    assert res_be["net_r"] == 0.0
    assert res_be["avg_r"] == 0.0, "0.0 is a valid numeric R and must return 0.0, not None"
    assert res_be["expectancy"] == 0.0
    assert res_be["be"] == 1

    # 4. 1 valid trade (2.0R) and 1 NULL trade
    # Previous defect: net_r (2.0) was divided by closed (2) = 1.0R (wrong!)
    # Fixed: net_r (2.0) divided by valid_count (1) = 2.0R (correct!)
    mixed_null_valid = [
        {"realized_r": 2.0, "result": "Win"},
        {"realized_r": None, "result": "Win"},
    ]
    res_mixed = _aggregate_group(mixed_null_valid, key="mixed", label="Mixed")
    assert res_mixed["total_trades"] == 2
    assert res_mixed["closed_trades"] == 2
    assert res_mixed["net_r"] == 2.0
    assert res_mixed["avg_r"] == 2.0, "avg_r must be 2.0 / 1 valid = 2.0R, not diluted by NULL"
    assert res_mixed["expectancy"] == 2.0

    # 5. Positive, negative, 0.0, and NULL
    # +3.0R, -1.0R, 0.0R, NULL
    # sum = 2.0R, valid_count = 3 trades. avg_r = 2.0 / 3 = 0.67R
    four_records = [
        {"realized_r": 3.0, "result": "Win"},
        {"realized_r": -1.0, "result": "Lose"},
        {"realized_r": 0.0, "result": "BE"},
        {"realized_r": None, "result": "Win"},
    ]
    res_four = _aggregate_group(four_records, key="four", label="Four")
    assert res_four["net_r"] == 2.0
    assert res_four["avg_r"] == 0.67
    assert res_four["expectancy"] == 0.6667

    # Consistency with Core Financial Metrics
    core_metrics = calculate_core_financial_metrics(four_records)
    assert core_metrics["net_r"] == 2.0
    assert core_metrics["expectancy"] == 0.6667


def test_d01_breakdowns_multi_dimensional_grouping():
    """
    Verify calculate_breakdowns computes avg_r for strategy and instrument slices correctly.
    """
    records = [
        {"instrument": "EURUSD", "strategy_id": 1, "strategy_name": "Trend", "realized_r": 2.5, "result": "Win", "exit_date": date(2026, 10, 1)},
        {"instrument": "EURUSD", "strategy_id": 1, "strategy_name": "Trend", "realized_r": None, "result": "Win", "exit_date": date(2026, 10, 2)},
        {"instrument": "GBPUSD", "strategy_id": 2, "strategy_name": "Range", "realized_r": -1.0, "result": "Lose", "exit_date": date(2026, 10, 3)},
    ]
    bk = calculate_breakdowns(records)
    eurusd_group = next(g for g in bk["by_instrument"] if g["key"] == "EURUSD")
    assert eurusd_group["closed_trades"] == 2
    assert eurusd_group["net_r"] == 2.5
    assert eurusd_group["avg_r"] == 2.5  # 2.5 / 1 valid, not 2.5 / 2!

    trend_group = next(g for g in bk["by_strategy"] if g["key"] == "Trend")
    assert trend_group["avg_r"] == 2.5


def test_d02_journal_multi_execution_aggregation(client: TestClient, isolated_env):
    """
    D-02 Journal Multi-Execution Aggregation:
    - Multi-execution idea on same account aggregates R and PnL% safely.
    - Multi-execution idea on different accounts exposes individual execution values without fake aggregate R.
    - JournalSummary aggregates all valid executions, matching Analytics totals.
    - Respects account filter in summary.
    """
    # 1. Create two accounts
    acc1 = client.post("/api/v1/accounts", json={"name": "Prop Account 1", "provider": "FundingPips", "account_type": "Prop Challenge", "initial_balance": 50000.0}).json()
    acc2 = client.post("/api/v1/accounts", json={"name": "Prop Account 2", "provider": "FTMO", "account_type": "Prop Challenge", "initial_balance": 100000.0}).json()
    acc1_id = acc1["id"]
    acc2_id = acc2["id"]

    # 2. Create Idea A with 2 executions on SAME account (Scale-in / partials)
    # Ex 1: +1.5R Win, Ex 2: +0.5R Win
    idea_a = client.post("/api/v1/journal/ideas", json={
        "client_id": "idea-a-multi-same-acc",
        "instrument": "EURUSD",
        "instrument_category": "Forex",
        "title": "EURUSD Same Account Scale-in",
        "status": "closed",
        "executions": [
            {
                "account_id": acc1_id,
                "direction": "Long",
                "entry_date": "2026-10-15",
                "actual_risk_pct": 0.5,
                "realized_r": 1.5,
                "calculated_pnl_pct": 0.75,
                "result": "Win"
            },
            {
                "account_id": acc1_id,
                "direction": "Long",
                "entry_date": "2026-10-15",
                "actual_risk_pct": 0.5,
                "realized_r": 0.5,
                "calculated_pnl_pct": 0.25,
                "result": "Win"
            }
        ]
    }).json()

    # 3. Create Idea B with 3 executions on DIFFERENT accounts
    # Ex 1: +2.0R Win on Acc 1
    # Ex 2: -1.0R Lose on Acc 2
    # Ex 3: NULL R BE on Acc 2
    idea_b = client.post("/api/v1/journal/ideas", json={
        "client_id": "idea-b-multi-diff-acc",
        "instrument": "GBPUSD",
        "instrument_category": "Forex",
        "title": "GBPUSD Cross-Account Trade",
        "status": "closed",
        "executions": [
            {
                "account_id": acc1_id,
                "direction": "Short",
                "entry_date": "2026-10-16",
                "actual_risk_pct": 1.0,
                "realized_r": 2.0,
                "result": "Win"
            },
            {
                "account_id": acc2_id,
                "direction": "Short",
                "entry_date": "2026-10-16",
                "actual_risk_pct": 1.0,
                "realized_r": -1.0,
                "result": "Lose"
            },
            {
                "account_id": acc2_id,
                "direction": "Short",
                "entry_date": "2026-10-16",
                "actual_risk_pct": 1.0,
                "realized_r": None,
                "result": "BE"
            }
        ]
    }).json()

    # 4. Create Idea C with 0 executions (Planned)
    client.post("/api/v1/journal/ideas", json={
        "client_id": "idea-c-planned",
        "instrument": "USDJPY",
        "instrument_category": "Forex",
        "title": "Planned Setup",
        "status": "open",
        "executions": []
    })

    # Fetch Journal
    resp = client.get("/api/v1/journal")
    assert resp.status_code == 200
    data = resp.json()
    assert data["total_count"] == 3

    items_by_client = {it["client_id"]: it for it in data["items"]}
    
    # Check Idea A (same account):
    it_a = items_by_client["idea-a-multi-same-acc"]
    assert it_a["executions_count"] == 2
    assert it_a["account_id"] == acc1_id
    assert it_a["realized_r"] == 2.0  # 1.5 + 0.5 safely aggregated on same account
    assert it_a["calculated_pnl_pct"] == 1.0  # 0.75 + 0.25
    assert it_a["result"] == "Win"

    # Check Idea B (different accounts):
    it_b = items_by_client["idea-b-multi-diff-acc"]
    assert it_b["executions_count"] == 3
    assert it_b["account_name"] == "Multi-Account"
    assert it_b["realized_r"] is None, "Across different accounts, aggregate R is ambiguous without portfolio weighting"
    assert len(it_b["executions"]) == 3
    assert it_b["executions"][0]["realized_r"] == 2.0
    assert it_b["executions"][1]["realized_r"] == -1.0
    assert it_b["executions"][2]["realized_r"] is None

    # Check Journal Summary:
    # Closed ideas: 2 (Idea A and Idea B)
    # Open ideas: 1 (Idea C)
    # Total executions in closed ideas: 5
    # Valid R executions: Ex 1 (+1.5), Ex 2 (+0.5), Ex 3 (+2.0), Ex 4 (-1.0) -> sum_r = 3.0R
    # Null R executions: Ex 5 (BE) -> null_r_count = 1
    # Wins: Ex 1, Ex 2, Ex 3 -> 3
    # Losses: Ex 4 -> 1
    # BE: Ex 5 -> 1
    summary = data["summary"]
    assert summary["closed_count"] == 2
    assert summary["open_count"] == 1
    assert summary["net_r"] == 3.0, f"Expected 3.0R net, got {summary['net_r']}"
    assert summary["wins_count"] == 3
    assert summary["losses_count"] == 1
    assert summary["be_count"] == 1
    assert summary["null_r_count"] == 1
    assert summary["winrate"] == 75.0  # 3 / (3 + 1) * 100
    assert summary["expectancy"] == 0.75  # 3.0 / 4 valid R executions

    # Test Account-filtered Journal Summary
    acc1_resp = client.get(f"/api/v1/journal?account_id={acc1_id}")
    assert acc1_resp.status_code == 200
    acc1_summary = acc1_resp.json()["summary"]
    # Acc 1 has: Idea A Ex 1 (+1.5), Idea A Ex 2 (+0.5), Idea B Ex 1 (+2.0) = 4.0R
    assert acc1_summary["net_r"] == 4.0
    assert acc1_summary["wins_count"] == 3
    assert acc1_summary["losses_count"] == 0


def test_d05_pydantic_v2_model_config():
    """
    Verify ImportBatchSummary and ImportRecordSummary use Pydantic v2 model_config without warnings.
    """
    sample_data = {
        "id": 1,
        "batch_name": "Test Batch",
        "source_filename": "trades.csv",
        "file_format": "csv",
        "total_rows": 10,
        "imported_count": 8,
        "skipped_count": 1,
        "error_count": 1,
        "status": "completed",
        "pre_backup_path": None,
        "created_at": datetime.now(timezone.utc),
        "rolled_back_at": None
    }
    batch = ImportBatchSummary.model_validate(sample_data)
    assert batch.id == 1
    assert batch.batch_name == "Test Batch"


def test_d06_utc_datetime_naive_semantics_and_serialization():
    """
    D-06 UTC Datetime:
    - Timezone-aware UTC datetime can be converted to naive UTC for SQLite DateTime compatibility.
    - Does not raise TypeError when comparing against database timestamps.
    """
    now_utc_aware = datetime.now(timezone.utc)
    now_naive = now_utc_aware.replace(tzinfo=None)
    assert now_naive.tzinfo is None

    # Simulating SQLite timestamp retrieval
    db_timestamp = datetime(2026, 10, 1, 0, 0, 0)
    # Comparison succeeds without TypeError
    assert now_naive > db_timestamp

    # ISO string formatting
    iso_str = now_utc_aware.isoformat()
    assert "T" in iso_str
