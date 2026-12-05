import pytest
from datetime import date
from backend.models.account import Account
from backend.models.trade import TradingIdea, Execution
from backend.models.challenge_rules import AccountChallengeProfile
from backend.services.analytics_service import get_analytics_breakdowns

def test_account_profit_target_progress(client, isolated_env, db_session):
    """
    Test Prop Challenge Profit Target Progress calculation across various states:
    1. In progress (positive profit)
    2. Loss (drawdown)
    3. Target achieved (>= target)
    4. Insufficient data (missing balance)
    5. No target (Personal account)
    """
    # 1. Create Challenge Account with 8% target ($5000)
    acc1 = Account(
        name="Prop Challenge 1",
        provider="FundingPips",
        account_type="Prop Challenge",
        initial_balance=5000.0,
        currency="USD",
        default_risk_pct=1.0,
    )
    db_session.add(acc1)
    db_session.flush()

    prof1 = AccountChallengeProfile(
        account_id=acc1.id,
        provider_id="fundingpips",
        program_id="standard",
        phase_id="step_1",
        account_size=5000.0,
        custom_overrides={"profit_target_pct": {"numeric_value": 8.0, "state": "known"}},
    )
    db_session.add(prof1)

    # Add trades with total profit $250 (+5.0%)
    idea1 = TradingIdea(client_id="t-idea-1", instrument="EURUSD", instrument_category="Forex", status="closed")
    db_session.add(idea1)
    db_session.flush()

    ex1 = Execution(
        idea_id=idea1.id, account_id=acc1.id, direction="Long",
        entry_date=date(2026, 10, 1), exit_date=date(2026, 10, 1),
        actual_risk_pct=1.0, realized_r=2.5, pnl_amount=250.0, result="Win"
    )
    db_session.add(ex1)

    # 2. Create Challenge Account with 10% target and Loss (-2%)
    acc2 = Account(
        name="Prop Challenge 2 Loss",
        provider="KeyFunding",
        account_type="Prop Challenge",
        initial_balance=10000.0,
        currency="USD",
        default_risk_pct=1.0,
    )
    db_session.add(acc2)
    db_session.flush()

    prof2 = AccountChallengeProfile(
        account_id=acc2.id,
        provider_id="keyfunding",
        program_id="standard",
        phase_id="step_1",
        account_size=10000.0,
        custom_overrides={"profit_target_pct": {"numeric_value": 10.0, "state": "known"}},
    )
    db_session.add(prof2)

    ex2 = Execution(
        idea_id=idea1.id, account_id=acc2.id, direction="Short",
        entry_date=date(2026, 10, 2), exit_date=date(2026, 10, 2),
        actual_risk_pct=1.0, realized_r=-2.0, pnl_amount=-200.0, result="Lose"
    )
    db_session.add(ex2)

    # 3. Create Challenge Account with 10% target and Achieved (10.5%)
    acc3 = Account(
        name="Prop Challenge 3 Achieved",
        provider="FTMO",
        account_type="Prop Challenge",
        initial_balance=10000.0,
        currency="USD",
        default_risk_pct=1.0,
    )
    db_session.add(acc3)
    db_session.flush()

    prof3 = AccountChallengeProfile(
        account_id=acc3.id,
        provider_id="ftmo",
        program_id="standard",
        phase_id="step_1",
        account_size=10000.0,
        custom_overrides={"profit_target_pct": {"numeric_value": 10.0, "state": "known"}},
    )
    db_session.add(prof3)

    ex3 = Execution(
        idea_id=idea1.id, account_id=acc3.id, direction="Long",
        entry_date=date(2026, 10, 3), exit_date=date(2026, 10, 3),
        actual_risk_pct=1.0, realized_r=10.5, pnl_amount=1050.0, result="Win"
    )
    db_session.add(ex3)

    # 4. Create Account with Insufficient Data (initial_balance is None)
    acc4 = Account(
        name="Prop Challenge 4 No Bal",
        provider="FundedNext",
        account_type="Prop Challenge",
        initial_balance=None,
        currency="USD",
        default_risk_pct=1.0,
    )
    db_session.add(acc4)
    db_session.flush()

    prof4 = AccountChallengeProfile(
        account_id=acc4.id,
        provider_id="fundednext",
        program_id="standard",
        phase_id="step_1",
        account_size=0.0,
        custom_overrides={"profit_target_pct": {"numeric_value": 8.0, "state": "known"}},
    )
    db_session.add(prof4)

    # 5. Create Personal Account (No Target)
    acc5 = Account(
        name="Personal Live",
        provider="IBKR",
        account_type="Personal Live",
        initial_balance=25000.0,
        currency="USD",
        default_risk_pct=1.0,
    )
    db_session.add(acc5)
    db_session.commit()

    # Query Breakdowns
    bk = get_analytics_breakdowns(db_session)
    items_by_acc = {b["key"]: b for b in bk["by_account"]}

    # Verify Account 1: In Progress (+5% of 8% target -> 62.5% progress, remaining 3.0 pp)
    b1 = items_by_acc[str(acc1.id)]
    assert b1["target_status"] == "in_progress"
    assert b1["profit_target_pct"] == 8.0
    assert b1["achieved_profit_pct"] == 5.0
    assert b1["achieved_profit_amount"] == 250.0
    assert b1["target_progress_pct"] == 62.5
    assert b1["remaining_pct_points"] == 3.0

    # Verify Account 2: Loss (-2% PnL -> 0% progress, remaining 12.0 pp)
    b2 = items_by_acc[str(acc2.id)]
    assert b2["target_status"] == "loss"
    assert b2["profit_target_pct"] == 10.0
    assert b2["achieved_profit_pct"] == -2.0
    assert b2["achieved_profit_amount"] == -200.0
    assert b2["target_progress_pct"] == 0.0
    assert b2["remaining_pct_points"] == 12.0

    # Verify Account 3: Achieved (10.5% >= 10% -> 100% progress, remaining 0.0 pp)
    b3 = items_by_acc[str(acc3.id)]
    assert b3["target_status"] == "achieved"
    assert b3["profit_target_pct"] == 10.0
    assert b3["achieved_profit_pct"] == 10.5
    assert b3["target_progress_pct"] == 100.0
    assert b3["remaining_pct_points"] == 0.0

    # Verify Account 4: Insufficient Data
    b4 = items_by_acc[str(acc4.id)]
    assert b4["target_status"] == "insufficient_data"

    # Verify Account 5: No Target
    b5 = items_by_acc[str(acc5.id)]
    assert b5["target_status"] == "no_target"
