import pytest
import uuid
from datetime import date
from decimal import Decimal
from fastapi.testclient import TestClient

from backend.models.account import Account
from backend.models.catalogs import Strategy, SetupFactor
from backend.models.trade import TradingIdea, Execution

def create_sample_setup(db_session):
    acc1 = Account(
        name="Main Prop",
        provider="FTMO",
        account_type="Prop Funded",
        currency="USD",
        initial_balance=100000.0,
        is_active=True
    )
    acc2 = Account(
        name="Personal Live",
        provider="Interactive Brokers",
        account_type="Personal Live",
        currency="EUR",
        initial_balance=50000.0,
        is_active=True
    )
    db_session.add_all([acc1, acc2])
    db_session.commit()

    strat1 = Strategy(name="Break & Retest", is_active=True)
    strat2 = Strategy(name="Liquidity Sweep", is_active=True)
    db_session.add_all([strat1, strat2])
    db_session.commit()

    factor1 = SetupFactor(name="FVG 15m", category="Structure", is_active=True)
    factor2 = SetupFactor(name="HTF Bias Alignment", category="Context", is_active=True)
    db_session.add_all([factor1, factor2])
    db_session.commit()

    return {
        "acc1": acc1,
        "acc2": acc2,
        "strat1": strat1,
        "strat2": strat2,
        "factor1": factor1,
        "factor2": factor2,
    }


def test_empty_journal_analytics(client: TestClient):
    """Scenario 1: Empty journal returns valid structures with zero sample size and null relative metrics."""
    res_overview = client.get("/api/v1/analytics/overview")
    assert res_overview.status_code == 200
    data = res_overview.json()
    assert data["sample_info"]["total_ideas"] == 0
    assert data["sample_info"]["total_executions"] == 0
    assert data["sample_info"]["eligible_closed_with_r"] == 0
    assert data["core_metrics"]["net_r"] is None
    assert data["core_metrics"]["winrate"] is None
    assert data["core_metrics"]["profit_factor"] is None
    assert data["core_metrics"]["profit_factor_status"] == "no_data"
    assert data["edge_concentration"]["eligible"] is False
    assert data["edge_concentration"]["top_5_pct_wins_share"] is None

    res_perf = client.get("/api/v1/analytics/performance")
    assert res_perf.status_code == 200
    perf = res_perf.json()
    assert len(perf["equity_curve"]) == 0
    assert perf["max_drawdown"] is None

    res_cal = client.get("/api/v1/analytics/calendar/daily?year=2026&month=10")
    assert res_cal.status_code == 200
    cal = res_cal.json()
    assert cal["monthly_summary"]["net_r"] == 0.0
    assert len(cal["days"]) == 0

    res_bk = client.get("/api/v1/analytics/breakdowns")
    assert res_bk.status_code == 200
    bk = res_bk.json()
    assert len(bk["by_account"]) == 0
    assert len(bk["by_session"]) == 0


def test_open_and_missed_exclusion(client: TestClient, db_session):
    """Scenario 2: Only Open and Missed trades exist; all excluded from financial metrics."""
    setup = create_sample_setup(db_session)

    # 1 open idea
    idea_open = TradingIdea(
        client_id=str(uuid.uuid4()),
        instrument="EURUSD",
        instrument_category="Forex",
        status="open",
    )
    db_session.add(idea_open)
    db_session.commit()

    exec_open = Execution(
        idea_id=idea_open.id,
        account_id=setup["acc1"].id,
        direction="Long",
        result="Open",
        entry_date=date(2026, 10, 1),
        actual_risk_pct=1.0,
    )
    # 1 missed idea
    idea_missed = TradingIdea(
        client_id=str(uuid.uuid4()),
        instrument="GBPUSD",
        instrument_category="Forex",
        status="missed",
    )
    db_session.add(idea_missed)
    db_session.commit()

    exec_missed = Execution(
        idea_id=idea_missed.id,
        account_id=setup["acc1"].id,
        direction="Short",
        result="Missed",
        entry_date=date(2026, 10, 2),
        actual_risk_pct=1.0,
        planned_rr=3.0,
    )
    db_session.add_all([exec_open, exec_missed])
    db_session.commit()

    res = client.get("/api/v1/analytics/overview")
    assert res.status_code == 200
    data = res.json()
    info = data["sample_info"]
    assert info["total_ideas"] == 2
    assert info["total_executions"] == 2
    assert info["eligible_closed_with_r"] == 0
    assert info["excluded_open"] == 1
    assert info["excluded_missed"] == 1
    assert info["excluded_null_r"] == 0
    assert data["core_metrics"]["net_r"] is None
    assert data["core_metrics"]["winrate"] is None


def test_only_wins_scenario(client: TestClient, db_session):
    """Scenario 3: Only winning trades (Profit Factor infinite_zero_losses, Winrate 100%)."""
    setup = create_sample_setup(db_session)

    idea = TradingIdea(
        client_id=str(uuid.uuid4()),
        instrument="EURUSD",
        instrument_category="Forex",
        status="closed"
    )
    db_session.add(idea)
    db_session.commit()

    for i in range(3):
        ex = Execution(
            idea_id=idea.id,
            account_id=setup["acc1"].id,
            direction="Long",
            entry_date=date(2026, 10, 2 + i),
            exit_date=date(2026, 10, 2 + i),
            realized_r=2.0,
            actual_risk_pct=1.0,
            result="Win",
        )
        db_session.add(ex)
    db_session.commit()

    res = client.get("/api/v1/analytics/overview")
    assert res.status_code == 200
    data = res.json()
    assert data["sample_info"]["eligible_closed_with_r"] == 3
    assert data["core_metrics"]["total_wins"] == 3
    assert data["core_metrics"]["total_losses"] == 0
    assert data["core_metrics"]["net_r"] == 6.0
    assert data["core_metrics"]["winrate"] == 100.0
    assert data["core_metrics"]["profit_factor"] is None
    assert data["core_metrics"]["profit_factor_status"] == "infinite_zero_losses"


def test_only_losses_scenario(client: TestClient, db_session):
    """Scenario 4: Only losing trades (Winrate 0%, Profit Factor 0.0 zero_wins)."""
    setup = create_sample_setup(db_session)

    idea = TradingIdea(
        client_id=str(uuid.uuid4()),
        instrument="EURUSD",
        instrument_category="Forex",
        status="closed"
    )
    db_session.add(idea)
    db_session.commit()

    for i in range(2):
        ex = Execution(
            idea_id=idea.id,
            account_id=setup["acc1"].id,
            direction="Short",
            entry_date=date(2026, 10, 5 + i),
            exit_date=date(2026, 10, 5 + i),
            realized_r=-1.0,
            actual_risk_pct=1.0,
            result="Lose",
        )
        db_session.add(ex)
    db_session.commit()

    res = client.get("/api/v1/analytics/overview")
    assert res.status_code == 200
    data = res.json()
    assert data["core_metrics"]["total_wins"] == 0
    assert data["core_metrics"]["total_losses"] == 2
    assert data["core_metrics"]["net_r"] == -2.0
    assert data["core_metrics"]["winrate"] == 0.0
    assert data["core_metrics"]["profit_factor"] == 0.0
    assert data["core_metrics"]["profit_factor_status"] == "zero_wins"


def test_only_be_scenario(client: TestClient, db_session):
    """Scenario 5: Only breakeven trades (Winrate None, BE Rate 100%, Expectancy 0.0)."""
    setup = create_sample_setup(db_session)

    idea = TradingIdea(
        client_id=str(uuid.uuid4()),
        instrument="EURUSD",
        instrument_category="Forex",
        status="closed"
    )
    db_session.add(idea)
    db_session.commit()

    ex = Execution(
        idea_id=idea.id,
        account_id=setup["acc1"].id,
        direction="Long",
        entry_date=date(2026, 10, 8),
        exit_date=date(2026, 10, 8),
        realized_r=0.0,
        actual_risk_pct=1.0,
        result="BE",
    )
    db_session.add(ex)
    db_session.commit()

    res = client.get("/api/v1/analytics/overview")
    assert res.status_code == 200
    data = res.json()
    assert data["core_metrics"]["total_be"] == 1
    assert data["core_metrics"]["winrate"] is None
    assert data["core_metrics"]["be_rate"] == 100.0
    assert data["core_metrics"]["expectancy"] == 0.0
    assert data["core_metrics"]["profit_factor_status"] == "no_data"


def test_mixed_exact_math_and_timeseries(client: TestClient, db_session):
    """
    Scenario 6: Mixed trades with known mathematical values.
    Trades:
      1. +2.0 R (Win)
      2. -1.0 R (Loss)
      3.  0.0 R (BE)
      4. +3.0 R (Win)
      5. -1.5 R (Loss)
    Total Closed = 5
    Wins = 2, Losses = 2, BE = 1
    Gross Profit = 5.0 R
    Gross Loss = 2.5 R
    Net R = 2.5 R
    Winrate = 2 / (2 + 2) = 50.0%
    BE Rate = 1 / 5 = 20.0%
    Expectancy = 2.5 / 5 = 0.50 R
    Profit Factor = 5.0 / 2.5 = 2.00
    Average Win = 5.0 / 2 = 2.50 R
    Average Loss = -2.5 / 2 = -1.25 R
    """
    setup = create_sample_setup(db_session)
    idea = TradingIdea(
        client_id=str(uuid.uuid4()),
        instrument="EURUSD",
        instrument_category="Forex",
        status="closed",
        strategy_id=setup["strat1"].id,
    )
    db_session.add(idea)
    db_session.commit()

    records = [
        (date(2026, 10, 1), "10:00:00", 2.0, "Win"),
        (date(2026, 10, 2), "11:00:00", -1.0, "Lose"),
        (date(2026, 10, 3), "12:00:00", 0.0, "BE"),
        (date(2026, 10, 4), "14:00:00", 3.0, "Win"),
        (date(2026, 10, 5), "16:00:00", -1.5, "Lose"),
    ]

    for d, t, r, res_str in records:
        ex = Execution(
            idea_id=idea.id,
            account_id=setup["acc1"].id,
            direction="Long",
            entry_date=d,
            exit_date=d,
            exit_time=t,
            realized_r=r,
            actual_risk_pct=1.0,
            result=res_str,
        )
        db_session.add(ex)
    db_session.commit()

    # Overview check
    res_overview = client.get("/api/v1/analytics/overview")
    assert res_overview.status_code == 200
    core = res_overview.json()["core_metrics"]
    assert core["net_r"] == 2.5
    assert core["winrate"] == 50.0
    assert core["be_rate"] == 20.0
    assert core["expectancy"] == 0.5
    assert core["profit_factor"] == 2.0
    assert core["avg_win_r"] == 2.5
    assert core["avg_loss_r"] == -1.25

    # Performance check: Cumulative curve & Drawdown
    # Curve progression:
    # 1: +2.0 (Peak: 2.0, DD: 0)
    # 2: +1.0 (Peak: 2.0, DD: 1.0)
    # 3: +1.0 (Peak: 2.0, DD: 1.0)
    # 4: +4.0 (Peak: 4.0, DD: 0)
    # 5: +2.5 (Peak: 4.0, DD: 1.5)
    # Max Drawdown = 1.5 R (-1.50R)
    res_perf = client.get("/api/v1/analytics/performance")
    assert res_perf.status_code == 200
    perf = res_perf.json()
    assert len(perf["equity_curve"]) == 5
    assert perf["equity_curve"][-1]["cum_r"] == 2.5
    assert perf["max_drawdown"]["depth_r"] == 1.5
    assert core["max_drawdown_formatted"] == "-1.5R"
    # Recovery Factor = Net R / Max DD = 2.5 / 1.5 = 1.67
    assert core["recovery_factor"] == 1.67


def test_edge_concentration_calculation(client: TestClient, db_session):
    """
    Scenario 7: Edge Concentration requires >= 5 wins.
    With 5 wins: 10.0, 1.0, 1.0, 1.0, 1.0 -> Gross Win = 14.0 R
    Top 5% of 5 wins = ceil(0.25) = 1 trade (10.0 R)
    Share = 10.0 / 14.0 * 100% = 71.43% -> High Concentration Risk (> 50%)
    """
    setup = create_sample_setup(db_session)
    idea = TradingIdea(
        client_id=str(uuid.uuid4()),
        instrument="EURUSD",
        instrument_category="Forex",
        status="closed"
    )
    db_session.add(idea)
    db_session.commit()

    win_amounts = [10.0, 1.0, 1.0, 1.0, 1.0]
    for i, r in enumerate(win_amounts):
        ex = Execution(
            idea_id=idea.id,
            account_id=setup["acc1"].id,
            direction="Long",
            entry_date=date(2026, 10, 1 + i),
            exit_date=date(2026, 10, 1 + i),
            realized_r=r,
            actual_risk_pct=1.0,
            result="Win",
        )
        db_session.add(ex)
    db_session.commit()

    res = client.get("/api/v1/analytics/overview")
    assert res.status_code == 200
    ec = res.json()["edge_concentration"]
    assert ec["eligible"] is True
    assert ec["top_trades_count"] == 1
    assert ec["top_trades_sum_r"] == 10.0
    assert ec["gross_profit_r"] == 14.0
    assert ec["top_5_pct_wins_share"] == 71.4
    assert "найкращими угодами" in ec["interpretation"]


def test_multi_account_single_idea_breakdown(client: TestClient, db_session):
    """
    Scenario 8: Multi-account single idea:
    Idea level = 1 setup, Execution level = 2 executions across 2 accounts.
    """
    setup = create_sample_setup(db_session)
    idea = TradingIdea(
        client_id=str(uuid.uuid4()),
        instrument="EURUSD",
        instrument_category="Forex",
        status="closed",
        strategy_id=setup["strat1"].id,
    )
    db_session.add(idea)
    db_session.commit()

    # Exec 1 on Acc 1: +2.0 R
    ex1 = Execution(
        idea_id=idea.id,
        account_id=setup["acc1"].id,
        direction="Long",
        entry_date=date(2026, 10, 10),
        exit_date=date(2026, 10, 10),
        realized_r=2.0,
        actual_risk_pct=1.0,
        result="Win",
    )
    # Exec 2 on Acc 2: +1.5 R
    ex2 = Execution(
        idea_id=idea.id,
        account_id=setup["acc2"].id,
        direction="Long",
        entry_date=date(2026, 10, 10),
        exit_date=date(2026, 10, 10),
        realized_r=1.5,
        actual_risk_pct=1.0,
        result="Win",
    )
    db_session.add_all([ex1, ex2])
    db_session.commit()

    res = client.get("/api/v1/analytics/breakdowns")
    assert res.status_code == 200
    bk = res.json()
    acc_map = {item["key"]: item for item in bk["by_account"]}
    assert len(acc_map) == 2
    assert acc_map[str(setup["acc1"].id)]["closed_trades"] == 1
    assert acc_map[str(setup["acc1"].id)]["net_r"] == 2.0

    assert acc_map[str(setup["acc2"].id)]["closed_trades"] == 1
    assert acc_map[str(setup["acc2"].id)]["net_r"] == 1.5


def test_session_reliability_rule(client: TestClient, db_session):
    """
    Scenario 9: Execution with entry_time_source = 'auto' must be excluded from session breakdowns.
    Manual entry execution must be included.
    """
    setup = create_sample_setup(db_session)
    idea = TradingIdea(
        client_id=str(uuid.uuid4()),
        instrument="EURUSD",
        instrument_category="Forex",
        status="closed"
    )
    db_session.add(idea)
    db_session.commit()

    # Trade 1: Auto entry time -> excluded from session
    ex_auto = Execution(
        idea_id=idea.id,
        account_id=setup["acc1"].id,
        direction="Long",
        entry_date=date(2026, 10, 5),
        entry_time="10:30:00",
        trading_session="London",
        entry_time_source="auto",
        exit_date=date(2026, 10, 5),
        realized_r=3.0,
        actual_risk_pct=1.0,
        result="Win",
    )
    # Trade 2: Manual entry time -> included in session
    ex_manual = Execution(
        idea_id=idea.id,
        account_id=setup["acc1"].id,
        direction="Long",
        entry_date=date(2026, 10, 6),
        entry_time="10:30:00",
        trading_session="London",
        entry_time_source="manual",
        exit_date=date(2026, 10, 6),
        realized_r=2.0,
        actual_risk_pct=1.0,
        result="Win",
    )
    db_session.add_all([ex_auto, ex_manual])
    db_session.commit()

    res = client.get("/api/v1/analytics/breakdowns")
    assert res.status_code == 200
    bk = res.json()
    london = next((s for s in bk["by_session"] if s["key"] == "London"), None)
    assert london is not None
    # Auto trade was excluded from sessions per reliability rule
    assert london["closed_trades"] == 1
    assert london["net_r"] == 2.0


def test_setup_factors_many_to_many_breakdown(client: TestClient, db_session):
    """
    Scenario 10: Slices across multiple setup factors (M:N).
    A single idea tagged with 2 factors attributes correctly to both factors.
    """
    setup = create_sample_setup(db_session)
    idea = TradingIdea(
        client_id=str(uuid.uuid4()),
        instrument="EURUSD",
        instrument_category="Forex",
        status="closed",
    )
    db_session.add(idea)
    db_session.commit()

    # Link both factors
    idea.factors.extend([setup["factor1"], setup["factor2"]])
    db_session.commit()

    ex = Execution(
        idea_id=idea.id,
        account_id=setup["acc1"].id,
        direction="Long",
        entry_date=date(2026, 10, 7),
        exit_date=date(2026, 10, 7),
        realized_r=4.0,
        actual_risk_pct=1.0,
        result="Win",
    )
    db_session.add(ex)
    db_session.commit()

    res = client.get("/api/v1/analytics/breakdowns")
    assert res.status_code == 200
    bk = res.json()
    f_map = {item["key"]: item for item in bk["by_factor"]}
    assert setup["factor1"].name in f_map
    assert setup["factor2"].name in f_map
    assert f_map[setup["factor1"].name]["net_r"] == 4.0
    assert f_map[setup["factor2"].name]["net_r"] == 4.0


def test_calendar_aggregation_strictly_by_exit_date(client: TestClient, db_session):
    """
    Scenario 11: Calendar daily aggregation strictly groups by exit_date.
    Days with no trades are marked appropriately.
    """
    setup = create_sample_setup(db_session)
    idea = TradingIdea(
        client_id=str(uuid.uuid4()),
        instrument="EURUSD",
        instrument_category="Forex",
        status="closed"
    )
    db_session.add(idea)
    db_session.commit()

    ex1 = Execution(
        idea_id=idea.id,
        account_id=setup["acc1"].id,
        direction="Long",
        entry_date=date(2026, 10, 1),
        exit_date=date(2026, 10, 5),
        realized_r=3.0,
        actual_risk_pct=1.0,
        result="Win",
    )
    ex2 = Execution(
        idea_id=idea.id,
        account_id=setup["acc1"].id,
        direction="Long",
        entry_date=date(2026, 10, 2),
        exit_date=date(2026, 10, 5),
        realized_r=-1.0,
        actual_risk_pct=1.0,
        result="Lose",
    )
    db_session.add_all([ex1, ex2])
    db_session.commit()

    res = client.get("/api/v1/analytics/calendar/daily?year=2026&month=10")
    assert res.status_code == 200
    cal = res.json()
    assert cal["monthly_summary"]["net_r"] == 2.0
    assert cal["monthly_summary"]["total_closed"] == 2

    assert "2026-10-05" in cal["days"]
    day_stat = cal["days"]["2026-10-05"]
    assert day_stat["net_r"] == 2.0
    assert day_stat["status"] == "win"
    assert day_stat["trades_count"] == 2


def test_one_lose_one_open_on_same_account_scenario(client: TestClient, db_session):
    """
    Critical QA regression test:
    Scenario with 1 Lose + 1 Open execution on the same account:
    - Case A: Lose has Realized R = -1.0R.
      - Sample: total_ideas=2, total_executions=2, closed=1, open=1, eligible_closed_with_r=1.
      - Net R = -1.0R, Winrate = 0.0%, Expectancy = -1.0R.
      - Open is strictly excluded from financial aggregates and not treated as BE or 0R.
    - Case B: Lose has Realized R = None (unrecorded financial result).
      - Sample: closed=1, open=1, eligible_closed_with_r=0, excluded_null_r=1.
      - Net R = None, Winrate = None, Expectancy = None.
      - System correctly identifies null_r without inventing an R value.
    """
    setup = create_sample_setup(db_session)
    acc = setup["acc1"]

    # 1. Open Trade (EURUSD)
    idea_open = TradingIdea(
        client_id=str(uuid.uuid4()),
        instrument="EURUSD",
        instrument_category="Forex",
        status="open",
    )
    db_session.add(idea_open)
    db_session.commit()

    exec_open = Execution(
        idea_id=idea_open.id,
        account_id=acc.id,
        direction="Short",
        entry_date=date(2026, 10, 12),
        exit_date=None,
        actual_risk_pct=1.0,
        realized_r=None,
        result="Open",
    )
    db_session.add(exec_open)
    db_session.commit()

    # 2. Lose Trade with NULL R (BTCUSDT)
    idea_lose = TradingIdea(
        client_id=str(uuid.uuid4()),
        instrument="BTCUSDT",
        instrument_category="Crypto",
        status="closed",
    )
    db_session.add(idea_lose)
    db_session.commit()

    exec_lose = Execution(
        idea_id=idea_lose.id,
        account_id=acc.id,
        direction="Long",
        entry_date=date(2026, 10, 12),
        exit_date=date(2026, 10, 12),
        actual_risk_pct=0.5,
        realized_r=None,  # Null financial result
        result="Lose",
    )
    db_session.add(exec_lose)
    db_session.commit()

    # Check Analytics Overview for Case B (Lose with NULL R)
    res_b = client.get(f"/api/v1/analytics/overview?account_id={acc.id}")
    assert res_b.status_code == 200
    data_b = res_b.json()

    assert data_b["sample_info"]["total_ideas"] == 2
    assert data_b["sample_info"]["total_executions"] == 2
    assert data_b["sample_info"]["closed_executions"] == 1
    assert data_b["sample_info"]["open_executions"] == 1
    assert data_b["sample_info"]["eligible_closed_with_r"] == 0
    assert data_b["sample_info"]["excluded_null_r"] == 1
    assert data_b["sample_info"]["excluded_open"] == 1

    # Financial KPIs must remain N/A (None) — never turn into 0R or BE
    assert data_b["core_metrics"]["net_r"] is None
    assert data_b["core_metrics"]["winrate"] is None
    assert data_b["core_metrics"]["expectancy"] is None

    # Check Journal endpoint summary calculation
    res_j = client.get(f"/api/v1/journal?account_id={acc.id}")
    assert res_j.status_code == 200
    j_data = res_j.json()
    assert j_data["total_count"] == 2
    assert j_data["summary"]["closed_count"] == 1
    assert j_data["summary"]["open_count"] == 1
    assert j_data["summary"]["losses_count"] == 1
    assert j_data["summary"]["null_r_count"] == 1
    assert j_data["summary"]["net_r"] == 0.0

    # Case A: When user inputs Realized R = -1.0R on the Lose execution
    exec_lose.realized_r = -1.0
    db_session.commit()

    res_a = client.get(f"/api/v1/analytics/overview?account_id={acc.id}")
    assert res_a.status_code == 200
    data_a = res_a.json()

    assert data_a["sample_info"]["eligible_closed_with_r"] == 1
    assert data_a["sample_info"]["excluded_null_r"] == 0
    assert data_a["core_metrics"]["net_r"] == -1.0
    assert data_a["core_metrics"]["winrate"] == 0.0
    assert data_a["core_metrics"]["expectancy"] == -1.0
    assert data_a["core_metrics"]["total_losses"] == 1
    assert data_a["core_metrics"]["total_wins"] == 0
    assert data_a["core_metrics"]["total_be"] == 0

