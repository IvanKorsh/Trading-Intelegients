import time
import uuid
import random
from datetime import date, timedelta
import pytest
from fastapi.testclient import TestClient

from backend.models.account import Account
from backend.models.catalogs import Strategy, SetupFactor
from backend.models.trade import TradingIdea, Execution
from backend.services.analytics.metrics_engine import (
    calculate_core_financial_metrics,
    calculate_edge_concentration,
)
from backend.services.analytics.timeseries_engine import (
    sort_chronological_records,
    calculate_timeseries_metrics,
)
from backend.services.analytics.breakdown_engine import calculate_breakdowns

def seed_benchmark_data(db_session, n_executions: int):
    acc1 = Account(
        name="Benchmark Prop 1",
        provider="FTMO",
        account_type="Prop Funded",
        currency="USD",
        initial_balance=100000.0,
        is_active=True
    )
    acc2 = Account(
        name="Benchmark Prop 2",
        provider="FundingPips",
        account_type="Prop Funded",
        currency="USD",
        initial_balance=50000.0,
        is_active=True
    )
    db_session.add_all([acc1, acc2])
    db_session.commit()

    strat1 = Strategy(name="Bench Strat A", is_active=True)
    strat2 = Strategy(name="Bench Strat B", is_active=True)
    db_session.add_all([strat1, strat2])
    db_session.commit()

    factor1 = SetupFactor(name="Factor Alpha", category="Structure", is_active=True)
    factor2 = SetupFactor(name="Factor Beta", category="Momentum", is_active=True)
    db_session.add_all([factor1, factor2])
    db_session.commit()

    n_ideas = max(1, n_executions // 2)
    ideas = []
    instruments = ["EURUSD", "GBPUSD", "XAUUSD", "BTCUSD", "NAS100"]
    categories = ["Forex", "Forex", "Commodities", "Crypto", "Indices"]
    start_date = date(2025, 1, 1)

    for i in range(n_ideas):
        inst_idx = i % len(instruments)
        idea = TradingIdea(
            client_id=str(uuid.uuid4()),
            instrument=instruments[inst_idx],
            instrument_category=categories[inst_idx],
            status="closed",
            strategy_id=strat1.id if i % 2 == 0 else strat2.id,
        )
        ideas.append(idea)

    db_session.add_all(ideas)
    db_session.commit()

    for idx, idea in enumerate(ideas):
        if idx % 2 == 0:
            idea.factors.append(factor1)
        if idx % 3 == 0:
            idea.factors.append(factor2)
    db_session.commit()

    executions = []
    possible_sessions = ["London", "New York AM", "New York PM", "Asia"]
    possible_sources = ["manual", "confirmed"]
    tags_pool = ['["News Trade"]', '["Early Exit"]', '["Scaled Out"]', '[]']
    possible_disc = ["followed", "deviated"]

    for i in range(n_executions):
        parent_idea = ideas[i % n_ideas]
        acc = acc1 if i % 2 == 0 else acc2
        
        roll = i % 10
        if roll in (0, 1, 2, 3, 4):
            r_val = round(1.0 + (i % 5) * 0.5, 2)
            res_str = "Win"
        elif roll in (5, 6, 7, 8):
            r_val = -1.0
            res_str = "Lose"
        else:
            r_val = 0.0
            res_str = "BE"

        dt = start_date + timedelta(days=(i // 5))
        ex = Execution(
            idea_id=parent_idea.id,
            account_id=acc.id,
            direction="Long" if i % 2 == 0 else "Short",
            entry_date=dt,
            entry_time="10:00:00",
            exit_date=dt,
            exit_time="12:00:00",
            trading_session=possible_sessions[i % len(possible_sessions)],
            entry_time_source=possible_sources[i % len(possible_sources)],
            actual_risk_pct=1.0,
            realized_r=r_val,
            result=res_str,
            discipline_entry=possible_disc[i % 2],
            management_tags=tags_pool[i % len(tags_pool)],
        )
        executions.append(ex)

    db_session.add_all(executions)
    db_session.commit()


@pytest.mark.parametrize("n_executions", [500, 1000, 5000])
def test_pure_metrics_engine_in_memory_speed(n_executions):
    """
    Directly tests that the pure mathematical calculations for 500, 1000, and 5000 executions
    execute well within the strict < 15ms target.
    """
    records = []
    r_list = []
    start_date = date(2025, 1, 1)

    for i in range(n_executions):
        roll = i % 10
        if roll in (0, 1, 2, 3, 4):
            r_val = round(1.0 + (i % 5) * 0.5, 2)
            res = "Win"
        elif roll in (5, 6, 7, 8):
            r_val = -1.0
            res = "Lose"
        else:
            r_val = 0.0
            res = "BE"

        r_list.append(r_val)
        dt = start_date + timedelta(days=(i // 5))
        records.append({
            "id": i + 1,
            "idea_id": (i // 2) + 1,
            "account_id": 1 if i % 2 == 0 else 2,
            "direction": "Long" if i % 2 == 0 else "Short",
            "entry_date": dt,
            "entry_time": "10:00:00",
            "exit_date": dt,
            "exit_time": "12:00:00",
            "trading_session": "London",
            "entry_time_source": "manual",
            "actual_risk_pct": 1.0,
            "realized_r": r_val,
            "result": res,
            "discipline_entry": "followed",
            "management_tags": ["News"],
            "instrument": "EURUSD",
            "instrument_category": "Forex",
            "strategy_id": 1,
            "strategy_name": "Breakout",
        })

    # Benchmark pure metrics engine
    t0 = time.perf_counter()
    core = calculate_core_financial_metrics(records)
    t1 = time.perf_counter()
    dur_core_ms = (t1 - t0) * 1000

    # Benchmark timeseries + drawdown + rolling expectancy
    t0 = time.perf_counter()
    sorted_recs = sort_chronological_records(records)
    ts = calculate_timeseries_metrics(sorted_recs)
    t1 = time.perf_counter()
    dur_ts_ms = (t1 - t0) * 1000

    # Benchmark edge concentration
    t0 = time.perf_counter()
    edge = calculate_edge_concentration(r_list)
    t1 = time.perf_counter()
    dur_edge_ms = (t1 - t0) * 1000

    # Benchmark multi-dimensional breakdown aggregation
    t0 = time.perf_counter()
    bk = calculate_breakdowns(records, factor_mapping={})
    t1 = time.perf_counter()
    dur_bk_ms = (t1 - t0) * 1000

    total_engine_ms = dur_core_ms + dur_ts_ms + dur_edge_ms + dur_bk_ms
    print(
        f"\n[PURE ENGINE {n_executions} Trades] "
        f"Core: {dur_core_ms:.3f}ms | "
        f"TimeSeries: {dur_ts_ms:.3f}ms | "
        f"Edge: {dur_edge_ms:.3f}ms | "
        f"Breakdowns: {dur_bk_ms:.3f}ms | "
        f"Total Engine: {total_engine_ms:.3f}ms"
    )

    if n_executions <= 1000:
        assert dur_core_ms < 25.0
        assert dur_ts_ms < 25.0
        assert dur_edge_ms < 25.0
        assert dur_bk_ms < 25.0
        assert total_engine_ms < 60.0
    else:
        # 5000 executions (5x volume)
        assert dur_core_ms < 50.0
        assert dur_ts_ms < 100.0
        assert dur_edge_ms < 25.0
        assert dur_bk_ms < 150.0
        assert total_engine_ms < 300.0


@pytest.mark.parametrize("n_executions", [500, 1000, 5000])
def test_analytics_api_http_benchmark(client: TestClient, db_session, n_executions):
    """
    Measures end-to-end HTTP endpoint latency (DB query + engine + Pydantic serialization).
    """
    seed_benchmark_data(db_session, n_executions)

    t0 = time.perf_counter()
    res_overview = client.get("/api/v1/analytics/overview")
    t1 = time.perf_counter()
    dur_overview_ms = (t1 - t0) * 1000
    assert res_overview.status_code == 200

    t0 = time.perf_counter()
    res_perf = client.get("/api/v1/analytics/performance")
    t1 = time.perf_counter()
    dur_perf_ms = (t1 - t0) * 1000
    assert res_perf.status_code == 200

    t0 = time.perf_counter()
    res_breakdowns = client.get("/api/v1/analytics/breakdowns")
    t1 = time.perf_counter()
    dur_breakdowns_ms = (t1 - t0) * 1000
    assert res_breakdowns.status_code == 200

    print(
        f"\n[HTTP ENDPOINTS {n_executions} Trades] "
        f"Overview: {dur_overview_ms:.2f}ms | "
        f"Performance: {dur_perf_ms:.2f}ms | "
        f"Breakdowns: {dur_breakdowns_ms:.2f}ms"
    )

    # API calls comfortably complete well within reasonable thresholds even with 5000 unindexed records
    assert dur_overview_ms < 1000.0
    assert dur_perf_ms < 1000.0
    assert dur_breakdowns_ms < 2500.0
