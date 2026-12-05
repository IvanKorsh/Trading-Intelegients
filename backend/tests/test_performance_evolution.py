import pytest
from datetime import date

from backend.models.account import Account
from backend.models.trade import TradingIdea, Execution
from backend.services.analytics.breakdown_engine import (
    calculate_window_comparisons,
    calculate_mistake_evolution,
    calculate_discipline_vs_performance,
)


def test_window_comparisons_logic():
    # Synthetic records with 25 trades
    records = []
    for i in range(25):
        records.append({
            "id": i + 1,
            "realized_r": 1.0 if i % 2 == 0 else -1.0,
            "effective_date": date(2026, 8, 1 + (i % 28)),
            "result": "Win" if i % 2 == 0 else "Lose"
        })

    # Test window calculations
    res = calculate_window_comparisons(records)

    # Window 10: 25 >= 20 -> full comparison
    assert res["10"]["eligible"] is True
    assert res["10"]["status"] == "full"
    assert res["10"]["recent"]["sample_size"] == 10
    assert res["10"]["prior"]["sample_size"] == 10

    # Window 20: 20 <= 25 < 40 -> partial comparison
    assert res["20"]["eligible"] is False
    assert res["20"]["status"] == "partial"
    assert res["20"]["recent"]["sample_size"] == 20
    assert res["20"]["prior"]["sample_size"] == 5

    # Window 50: 25 < 50 -> insufficient_data
    assert res["50"]["eligible"] is False
    assert res["50"]["status"] == "insufficient_data"
    assert res["50"]["recent"]["sample_size"] == 25


def test_mistake_evolution_sorting_and_empty_state():
    # 1. Empty dataset or trades without tags
    no_tag_records = [
        {"id": 1, "realized_r": 1.0, "discipline_entry": "unrated", "management_tags": []},
        {"id": 2, "realized_r": -1.0, "discipline_entry": "unrated", "management_tags": []},
    ]
    assert calculate_mistake_evolution(no_tag_records, 20) == []

    # 2. Dataset with tags and deviations
    tagged_records = []
    # Prior block (first 10): 1 SL moved to BE, 0 early exit
    for i in range(10):
        tags = ["SL moved to BE"] if i == 0 else []
        tagged_records.append({
            "id": i + 1,
            "realized_r": 0.0,
            "discipline_entry": "followed",
            "management_tags": tags
        })
    # Recent block (last 10): 4 SL moved to BE, 2 early exit
    for i in range(10, 20):
        tags = ["SL moved to BE"] if i < 14 else (["Early Exit"] if i < 16 else [])
        tagged_records.append({
            "id": i + 1,
            "realized_r": 0.0,
            "discipline_entry": "deviated" if i == 19 else "followed",
            "management_tags": tags
        })

    ev = calculate_mistake_evolution(tagged_records, window_size=10)
    assert len(ev) >= 2
    # Verify that the tag with highest delta_pp is first (deterioration)
    assert ev[0]["trend"] == "deteriorating"
    assert ev[0]["delta_pp"] > 0
    # Check Ukrainian label mapping
    assert any("Передчасне" in item["label_uk"] for item in ev)


def test_discipline_vs_performance_and_unrated_isolation():
    records = [
        # Followed trades
        {"id": 1, "realized_r": 2.0, "discipline_entry": "followed", "discipline_management": "followed", "discipline_exit": "followed"},
        {"id": 2, "realized_r": 1.5, "discipline_entry": "followed", "discipline_management": "followed", "discipline_exit": "followed"},
        # Deviated trade
        {"id": 3, "realized_r": -1.0, "discipline_entry": "deviated", "discipline_management": "followed", "discipline_exit": "followed"},
        # Unrated trades (MUST NOT be treated as followed!)
        {"id": 4, "realized_r": -1.0, "discipline_entry": "unrated", "discipline_management": "unrated", "discipline_exit": "unrated"},
        {"id": 5, "realized_r": 3.0, "discipline_entry": "unrated", "discipline_management": "unrated", "discipline_exit": "unrated"},
    ]

    res = calculate_discipline_vs_performance(records)
    assert res["eligible"] is True
    assert res["total_rated_count"] == 3
    assert res["total_unrated_count"] == 2
    assert res["is_small_sample"] is True

    # Followed group
    assert res["followed"]["count"] == 2
    assert res["followed"]["net_r"] == 3.5
    assert res["followed"]["expectancy"] == 1.75
    assert res["followed"]["winrate"] == 100.0

    # Deviated group
    assert res["deviated"]["count"] == 1
    assert res["deviated"]["net_r"] == -1.0
    assert res["deviated"]["expectancy"] == -1.0
    assert res["deviated"]["winrate"] == 0.0

    # Phases
    entry_phase = next(p for p in res["phases"] if p["phase_key"] == "entry")
    assert entry_phase["followed"]["count"] == 2
    assert entry_phase["deviated"]["count"] == 1
    assert entry_phase["unrated_count"] == 2
    assert entry_phase["adherence_pct"] == 66.7


def test_performance_endpoint_rolling_series_contract(db_session, client):
    acc = Account(
        name="Test Acc",
        provider="FundingPips",
        account_type="Prop Funded",
        currency="USD",
        initial_balance=100000.0,
        is_active=True
    )
    db_session.add(acc)
    db_session.commit()

    for i in range(25):
        idea = TradingIdea(
            client_id=f"idea-perf-{i}",
            instrument="EURUSD",
            instrument_category="Forex",
            status="closed"
        )
        db_session.add(idea)
        db_session.flush()
        ex = Execution(
            idea_id=idea.id,
            account_id=acc.id,
            direction="Long",
            entry_date=date(2026, 8, 1 + (i % 28)),
            exit_date=date(2026, 8, 1 + (i % 28)),
            actual_risk_pct=1.0,
            realized_r=1.0 if i % 2 == 0 else -0.5,
            result="Win" if i % 2 == 0 else "Lose"
        )
        db_session.add(ex)
    db_session.commit()

    resp_pf = client.get("/api/v1/analytics/performance")
    assert resp_pf.status_code == 200
    data_pf = resp_pf.json()
    assert "rolling_expectancy_series" in data_pf
    assert "rolling_expectancy_series_10" in data_pf
    assert "rolling_expectancy_series_50" in data_pf
    assert len(data_pf["rolling_expectancy_series_10"]) > 0

    resp_bk = client.get("/api/v1/analytics/breakdowns")
    assert resp_bk.status_code == 200
    data_bk = resp_bk.json()
    assert "window_comparisons" in data_bk
    assert "10" in data_bk["window_comparisons"]
    assert "20" in data_bk["window_comparisons"]
    assert "50" in data_bk["window_comparisons"]
    assert "mistake_evolution" in data_bk
    assert "discipline_vs_performance" in data_bk
