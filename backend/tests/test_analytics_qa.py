import pytest
import uuid
from datetime import date
from fastapi.testclient import TestClient

from backend.models.account import Account
from backend.models.catalogs import Strategy, SetupFactor
from backend.models.trade import TradingIdea, Execution
from backend.tests.test_analytics import create_sample_setup


def test_r_distribution_complete_partition(client: TestClient, db_session):
    """
    Final QA 1: Verify every possible Realized R value falls into exactly one bin:
    Specific test values: -1.5R, -1.0R, -0.5R, -0.4R, 0.0R, +0.2R, +0.5R, +1.0R, +2.0R, +3.0R, +4.5R
    Sum of bin counts must strictly equal eligible closed trades with exit_date.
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

    test_r_values = [-1.5, -1.0, -0.5, -0.4, 0.0, 0.2, 0.5, 1.0, 2.0, 3.0, 4.5]
    for idx, r_val in enumerate(test_r_values):
        ex = Execution(
            idea_id=idea.id,
            account_id=setup["acc1"].id,
            direction="Long",
            entry_date=date(2026, 10, 1),
            exit_date=date(2026, 10, 1 + idx),
            realized_r=r_val,
            actual_risk_pct=1.0,
            result="Win" if r_val > 0 else ("Lose" if r_val < 0 else "BE"),
        )
        db_session.add(ex)
    db_session.commit()

    res = client.get("/api/v1/analytics/performance")
    assert res.status_code == 200
    perf = res.json()
    r_dist = perf["r_distribution"]
    # Check bins: ["< -1R", "[-1R, 0R)", "0R (BE)", "(0R, +2R)", "[+2R, +3R]", "> +3R"]
    assert r_dist["bins"] == ["< -1R", "[-1R, 0R)", "0R (BE)", "(0R, +2R)", "[+2R, +3R]", "> +3R"]
    counts = r_dist["counts"]
    assert len(counts) == 6
    assert sum(counts) == len(test_r_values)

    # Bin 0: < -1R (-1.5) -> 1
    assert counts[0] == 1
    # Bin 1: -1R to 0R [-1.0, -0.001) (-1.0, -0.5, -0.4) -> 3
    assert counts[1] == 3
    # Bin 2: 0R (BE) [-0.001, +0.001] (0.0) -> 1
    assert counts[2] == 1
    # Bin 3: +0.001 to +2.0 (+0.2, +0.5, +1.0) -> 3
    assert counts[3] == 3
    # Bin 4: +2.0 to +3.0 [2.0, 3.0] (+2.0, +3.0) -> 2
    assert counts[4] == 2
    # Bin 5: > +3.0 (+4.5) -> 1
    assert counts[5] == 1


def test_combined_filters_cross_endpoint_consistency(client: TestClient, db_session):
    """
    Final QA 2: Combined filters (account + instrument + strategy + factor + direction + date range)
    must produce completely consistent sample sizes and totals across Overview, Performance, Calendar, Breakdowns.
    """
    setup = create_sample_setup(db_session)
    
    # Target idea matching all filters
    idea_target = TradingIdea(
        client_id=str(uuid.uuid4()),
        instrument="EURUSD",
        instrument_category="Forex",
        status="closed",
        strategy_id=setup["strat1"].id
    )
    # Non-target idea (wrong instrument & strategy)
    idea_other = TradingIdea(
        client_id=str(uuid.uuid4()),
        instrument="GBPUSD",
        instrument_category="Forex",
        status="closed",
        strategy_id=setup["strat2"].id
    )
    db_session.add_all([idea_target, idea_other])
    db_session.commit()

    # Link factor 1 to target idea
    idea_target.factors.append(setup["factor1"])
    db_session.commit()

    # Executions for target idea
    # Target exec 1: Matches all (acc1, Long, date 2026-10-05) -> Win 2.0R
    ex_target_1 = Execution(
        idea_id=idea_target.id,
        account_id=setup["acc1"].id,
        direction="Long",
        entry_date=date(2026, 10, 5),
        exit_date=date(2026, 10, 5),
        realized_r=2.0,
        actual_risk_pct=1.0,
        result="Win",
        trading_session="London",
        entry_time_source="manual",
    )
    # Target exec 2: Matches all (acc1, Long, date 2026-10-06) -> Win 1.5R
    ex_target_2 = Execution(
        idea_id=idea_target.id,
        account_id=setup["acc1"].id,
        direction="Long",
        entry_date=date(2026, 10, 6),
        exit_date=date(2026, 10, 6),
        realized_r=1.5,
        actual_risk_pct=1.0,
        result="Win",
        trading_session="London",
        entry_time_source="manual",
    )
    # Exclude 1: Wrong direction (Short)
    ex_wrong_dir = Execution(
        idea_id=idea_target.id,
        account_id=setup["acc1"].id,
        direction="Short",
        entry_date=date(2026, 10, 5),
        exit_date=date(2026, 10, 5),
        realized_r=1.0,
        actual_risk_pct=1.0,
        result="Win",
    )
    # Exclude 2: Wrong account (acc2)
    ex_wrong_acc = Execution(
        idea_id=idea_target.id,
        account_id=setup["acc2"].id,
        direction="Long",
        entry_date=date(2026, 10, 5),
        exit_date=date(2026, 10, 5),
        realized_r=1.0,
        actual_risk_pct=1.0,
        result="Win",
    )
    # Exclude 3: Outside date range
    ex_wrong_date = Execution(
        idea_id=idea_target.id,
        account_id=setup["acc1"].id,
        direction="Long",
        entry_date=date(2026, 9, 20),
        exit_date=date(2026, 9, 20),
        realized_r=1.0,
        actual_risk_pct=1.0,
        result="Win",
    )

    db_session.add_all([ex_target_1, ex_target_2, ex_wrong_dir, ex_wrong_acc, ex_wrong_date])
    db_session.commit()

    filter_params = (
        f"account_id={setup['acc1'].id}"
        f"&instrument=EURUSD"
        f"&strategy_id={setup['strat1'].id}"
        f"&factor_id={setup['factor1'].id}"
        f"&direction=Long"
        f"&start_date=2026-10-01"
        f"&end_date=2026-10-31"
    )

    # 1. Overview
    res_ov = client.get(f"/api/v1/analytics/overview?{filter_params}")
    assert res_ov.status_code == 200
    ov = res_ov.json()
    assert ov["sample_info"]["eligible_closed_with_r"] == 2
    assert ov["core_metrics"]["net_r"] == 3.5

    # 2. Performance
    res_pf = client.get(f"/api/v1/analytics/performance?{filter_params}")
    assert res_pf.status_code == 200
    pf = res_pf.json()
    assert pf["sample_info"]["eligible_closed_with_r"] == 2
    assert len(pf["equity_curve"]) == 2
    assert pf["equity_curve"][-1]["cum_r"] == 3.5

    # 3. Calendar
    res_cal = client.get(f"/api/v1/analytics/calendar/daily?year=2026&month=10&{filter_params}")
    assert res_cal.status_code == 200
    cal = res_cal.json()
    assert cal["sample_info"]["eligible_closed_with_r"] == 2
    assert cal["monthly_summary"]["net_r"] == 3.5
    assert cal["monthly_summary"]["total_closed"] == 2

    # 4. Breakdowns
    res_bk = client.get(f"/api/v1/analytics/breakdowns?{filter_params}")
    assert res_bk.status_code == 200
    bk = res_bk.json()
    assert bk["sample_info"]["eligible_closed_with_r"] == 2
    assert bk["by_account"][0]["net_r"] == 3.5
    assert bk["by_instrument"][0]["net_r"] == 3.5


def test_executions_without_exit_date_accounting(client: TestClient, db_session):
    """
    Final QA 3: Executions without exit_date are included in general financial metrics (Net R, Winrate, etc.)
    if closed with known R, but excluded from timeseries equity curve and calendar.
    Sample accounting must report excluded_no_exit_date explicitly.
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

    # Trade 1: Has exit_date (+2.0 R)
    ex1 = Execution(
        idea_id=idea.id,
        account_id=setup["acc1"].id,
        direction="Long",
        entry_date=date(2026, 10, 5),
        exit_date=date(2026, 10, 5),
        realized_r=2.0,
        actual_risk_pct=1.0,
        result="Win",
    )
    # Trade 2: Closed with known R (+1.5 R), but NO exit_date
    ex2 = Execution(
        idea_id=idea.id,
        account_id=setup["acc1"].id,
        direction="Long",
        entry_date=date(2026, 10, 6),
        exit_date=None,
        realized_r=1.5,
        actual_risk_pct=1.0,
        result="Win",
    )
    db_session.add_all([ex1, ex2])
    db_session.commit()

    # Overview: Net R includes both (3.5R), sample_info reports excluded_no_exit_date = 1
    res_ov = client.get("/api/v1/analytics/overview")
    assert res_ov.status_code == 200
    ov = res_ov.json()
    assert ov["core_metrics"]["net_r"] == 3.5
    assert ov["sample_info"]["eligible_closed_with_r"] == 2
    assert ov["sample_info"]["excluded_no_exit_date"] == 1

    # Performance: Equity curve has only 1 point (trade with exit_date)
    res_pf = client.get("/api/v1/analytics/performance")
    assert res_pf.status_code == 200
    pf = res_pf.json()
    assert len(pf["equity_curve"]) == 1
    assert pf["equity_curve"][0]["cum_r"] == 2.0
    assert pf["sample_info"]["excluded_no_exit_date"] == 1

    # Calendar: Only 1 trade on 2026-10-05
    res_cal = client.get("/api/v1/analytics/calendar/daily?year=2026&month=10")
    assert res_cal.status_code == 200
    cal = res_cal.json()
    assert cal["monthly_summary"]["total_closed"] == 1
    assert cal["monthly_summary"]["net_r"] == 2.0
    assert cal["sample_info"]["excluded_no_exit_date"] == 1


def test_discipline_unrated_not_treated_as_followed(client: TestClient, db_session):
    """
    Final QA 5: Unrated discipline must NEVER be counted as 'followed' or 'deviated'.
    Auto or legacy_unverified entry times must not be included in session breakdown.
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

    # Trade 1: discipline = unrated -> must NOT appear in followed or deviated
    ex_unrated = Execution(
        idea_id=idea.id,
        account_id=setup["acc1"].id,
        direction="Long",
        entry_date=date(2026, 10, 5),
        exit_date=date(2026, 10, 5),
        realized_r=2.0,
        actual_risk_pct=1.0,
        result="Win",
        discipline_entry="unrated",
        trading_session="London",
        entry_time_source="legacy_unverified",  # must be excluded from session too
    )
    # Trade 2: discipline = followed -> appears in followed
    ex_followed = Execution(
        idea_id=idea.id,
        account_id=setup["acc1"].id,
        direction="Long",
        entry_date=date(2026, 10, 6),
        exit_date=date(2026, 10, 6),
        realized_r=1.0,
        actual_risk_pct=1.0,
        result="Win",
        discipline_entry="followed",
        trading_session="London",
        entry_time_source="confirmed",
    )
    db_session.add_all([ex_unrated, ex_followed])
    db_session.commit()

    res_bk = client.get("/api/v1/analytics/breakdowns")
    assert res_bk.status_code == 200
    bk = res_bk.json()

    matrix = bk["discipline_matrix"]
    followed_win = next(c for c in matrix if c["discipline_status"] == "followed" and c["result_type"] == "Win")
    assert followed_win["count"] == 1
    assert followed_win["net_r"] == 1.0

    # Total cells with count > 0 in matrix is only 1
    non_empty_cells = [c for c in matrix if c["count"] > 0]
    assert len(non_empty_cells) == 1

    # Session breakdown: legacy_unverified was excluded, London only has 1 execution
    london = next(s for s in bk["by_session"] if s["key"] == "London")
    assert london["closed_trades"] == 1
    assert london["net_r"] == 1.0
