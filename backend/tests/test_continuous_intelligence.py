import os
import json
import pytest
from datetime import date
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.database import Base
from backend.models.trade import TradingIdea, Execution, DescriptionBlock, DelayedReview
from backend.models.catalogs import Strategy, SetupFactor
from backend.models.account import Account
from backend.services.continuous_intelligence_service import (
    compute_idea_fingerprint,
    get_batch_analysis_queue,
    compute_rolling_trends,
    run_batch_analysis,
    get_continuous_profile,
    get_deep_dive_cache,
    set_deep_dive_cache,
    load_continuous_data,
    save_continuous_data,
)
from backend.ai.mentor import chat_with_mentor
from backend.schemas.ai import MentorChatRequest
from backend.services.ai_secrets import set_test_mode
from backend.services.ai_connections_service import create_connection

@pytest.fixture
def test_db_session(tmp_path):
    # Isolated DB and isolated continuous intelligence JSON storage
    db_file = tmp_path / "test_continuous.db"
    json_file = tmp_path / "continuous_intelligence_test.json"
    os.environ["CONTINUOUS_AI_FILE"] = str(json_file)
    os.environ["DATA_DIR"] = str(tmp_path)
    os.environ["APP_ENV"] = "test"
    set_test_mode(True)
    create_connection(name="Test Mock Provider", provider="mock", model="mock-model", is_active=True)

    engine = create_engine(f"sqlite:///{db_file}")
    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = SessionLocal()

    # Seed test account
    acc = Account(id=1, name="Main Prop", provider="FTMO", account_type="Prop Funded", initial_balance=100000.0, is_active=True)
    db.add(acc)

    # Seed test strategy
    strat = Strategy(
        id=1,
        name="London Breakout",
        rules_notes="Enter on retest of 15m range with tight SL. Target 2R.",
        target_sessions="London",
        timeframes="15M",
        is_active=True
    )
    db.add(strat)
    db.commit()

    try:
        yield db
    finally:
        db.close()
        engine.dispose()
        if "CONTINUOUS_AI_FILE" in os.environ:
            del os.environ["CONTINUOUS_AI_FILE"]

def test_fingerprint_generation_and_stale_detection(test_db_session):
    db = test_db_session

    idea = TradingIdea(
        client_id="idea-test-1",
        instrument="EURUSD",
        instrument_category="Forex",
        status="closed",
        strategy_id=1,
    )
    db.add(idea)
    db.commit()
    db.refresh(idea)

    ex1 = Execution(
        idea_id=idea.id,
        account_id=1,
        direction="Long",
        entry_date=date(2026, 10, 10),
        entry_time="10:00:00",
        exit_date=date(2026, 10, 10),
        exit_time="11:30:00",
        actual_risk_pct=1.0,
        realized_r=2.0,
        planned_rr=2.0,
        result="Win",
        discipline_entry="followed",
        discipline_management="followed",
        discipline_exit="followed"
    )
    db.add(ex1)
    db.commit()
    db.refresh(idea)

    fp1 = compute_idea_fingerprint(idea)
    assert isinstance(fp1, str)
    assert len(fp1) == 64

    # Unchanged idea produces identical fingerprint
    fp1_again = compute_idea_fingerprint(idea)
    assert fp1 == fp1_again

    # Modify execution discipline -> fingerprint changes immediately (stale detection)
    ex1.discipline_management = "deviated"
    db.commit()
    db.refresh(idea)
    fp2 = compute_idea_fingerprint(idea)
    assert fp1 != fp2

    # Add description block -> fingerprint changes
    block = DescriptionBlock(
        idea_id=idea.id,
        section="analysis",
        timeframe="15M",
        content="Clean liquidity sweep before entry."
    )
    db.add(block)
    db.commit()
    db.refresh(idea)
    fp3 = compute_idea_fingerprint(idea)
    assert fp2 != fp3

def test_batch_queue_scanner(test_db_session):
    db = test_db_session

    # Seed 3 ideas
    for i in range(1, 4):
        idea = TradingIdea(
            client_id=f"queue-idea-{i}",
            instrument="GBPUSD",
            instrument_category="Forex",
            status="closed",
            strategy_id=1
        )
        db.add(idea)
        db.commit()
        db.refresh(idea)

        ex = Execution(
            idea_id=idea.id,
            account_id=1,
            direction="Short",
            entry_date=date(2026, 10, 12),
            actual_risk_pct=1.0,
            result="Lose",
            realized_r=-1.0
        )
        db.add(ex)
        db.commit()

    # Initially all 3 are NEW
    q1 = get_batch_analysis_queue(db)
    assert q1["total_journal_trades"] == 3
    assert q1["new_count"] == 3
    assert q1["modified_count"] == 0
    assert q1["pending_count"] == 3
    assert q1["up_to_date_count"] == 0
    assert q1["estimated_tokens"] == 3 * 750

    # Run batch on 2 of them
    res = run_batch_analysis(db, batch_size=2)
    assert res["status"] == "completed"
    assert res["processed_count"] == 2

    # Now 2 are UP_TO_DATE, 1 is NEW
    q2 = get_batch_analysis_queue(db)
    assert q2["up_to_date_count"] == 2
    assert q2["new_count"] == 1
    assert q2["pending_count"] == 1

def test_single_idea_multiple_executions_counted_as_one_setup(test_db_session):
    db = test_db_session

    idea = TradingIdea(
        client_id="multi-exec-idea",
        instrument="XAUUSD",
        instrument_category="Commodities",
        status="closed",
        strategy_id=1
    )
    db.add(idea)
    db.commit()
    db.refresh(idea)

    # 3 executions under 1 idea (scale in)
    for i in range(3):
        ex = Execution(
            idea_id=idea.id,
            account_id=1,
            direction="Long",
            entry_date=date(2026, 10, 14),
            actual_risk_pct=0.5,
            result="Win",
            realized_r=1.5
        )
        db.add(ex)
    db.commit()

    q = get_batch_analysis_queue(db)
    # Total ideas = 1, executions = 3
    assert q["total_journal_trades"] == 1
    assert q["total_executions"] == 3
    assert q["pending_count"] == 1  # 1 setup to analyze

    run_res = run_batch_analysis(db, batch_size=10)
    assert run_res["processed_count"] == 1
    assert run_res["executions_count"] == 3

def test_no_new_trades_zero_cost(test_db_session):
    db = test_db_session

    idea = TradingIdea(client_id="idea-up-to-date", instrument="US500", instrument_category="Indices", status="closed")
    db.add(idea)
    db.commit()
    db.refresh(idea)

    ex = Execution(idea_id=idea.id, account_id=1, direction="Long", entry_date=date(2026, 10, 15), actual_risk_pct=1.0, result="Win", realized_r=1.0)
    db.add(ex)
    db.commit()

    # First run processes it
    run1 = run_batch_analysis(db)
    assert run1["processed_count"] == 1

    # Second run immediately after -> no new trades, 0 cost!
    run2 = run_batch_analysis(db)
    assert run2["status"] == "no_new_trades"
    assert run2["processed_count"] == 0
    assert run2["tokens_used"] == 0
    assert run2["cost_usd"] == 0.0

def test_modified_trade_stale_invalidation(test_db_session):
    db = test_db_session

    idea = TradingIdea(client_id="idea-to-edit", instrument="BTCUSD", instrument_category="Crypto", status="closed", strategy_id=1)
    db.add(idea)
    db.commit()
    db.refresh(idea)

    ex = Execution(idea_id=idea.id, account_id=1, direction="Long", entry_date=date(2026, 10, 16), actual_risk_pct=1.0, result="Lose", realized_r=-1.0, discipline_entry="followed")
    db.add(ex)
    db.commit()

    # Analyze trade
    run_batch_analysis(db)
    q1 = get_batch_analysis_queue(db)
    assert q1["pending_count"] == 0

    # User edits trade execution discipline
    ex.discipline_entry = "deviated"
    db.commit()

    # Queue scanner detects MODIFIED status
    q2 = get_batch_analysis_queue(db)
    assert q2["pending_count"] == 1
    assert q2["modified_count"] == 1
    assert q2["queue"][0]["status"] == "MODIFIED"

    # Incremental batch re-analyzes only the modified trade
    run_res = run_batch_analysis(db)
    assert run_res["status"] == "completed"
    assert run_res["processed_count"] == 1

def test_deterministic_rolling_trends_calculation(test_db_session):
    db = test_db_session

    # Seed 15 executions
    idea = TradingIdea(client_id="trend-idea", instrument="EURUSD", instrument_category="Forex", status="closed", strategy_id=1)
    db.add(idea)
    db.commit()
    db.refresh(idea)

    for i in range(15):
        # 10 followed, 5 deviated; 10 wins, 5 losses, 3 BEs
        is_win = (i % 3 != 0)
        is_be = (i % 5 == 0)
        ex = Execution(
            idea_id=idea.id,
            account_id=1,
            direction="Long",
            entry_date=date(2026, 10, 1 + i),
            actual_risk_pct=1.0,
            realized_r=2.0 if is_win else (0.0 if is_be else -1.0),
            result="Win" if is_win else ("BE" if is_be else "Lose"),
            discipline_entry="followed",
            discipline_management="followed" if i < 10 else "deviated",
            discipline_exit="followed",
            exit_reason="Break-even Stop" if is_be else ("Take Profit" if is_win else "Stop Loss")
        )
        db.add(ex)
    db.commit()

    trends = compute_rolling_trends(db)
    assert trends["total_closed_executions"] == 15
    assert trends["rolling_10"]["count"] == 10
    assert trends["rolling_10"]["winrate"] is not None
    assert trends["rolling_10"]["premature_be_rate"] >= 0.0
    assert trends["rolling_20"]["count"] == 15
    assert trends["rolling_50"]["count"] == 15
    assert trends["discipline_trajectory"] in ("improving", "stable", "declining")
    assert len(trends["strategy_breakdown"]) == 1

def test_mentor_retrieval_from_persistent_profile(test_db_session):
    db = test_db_session

    # Seed and run batch to form persistent profile
    idea = TradingIdea(client_id="mentor-profile-idea", instrument="EURUSD", instrument_category="Forex", status="closed", strategy_id=1)
    db.add(idea)
    db.commit()
    db.refresh(idea)

    for i in range(5):
        ex = Execution(
            idea_id=idea.id,
            account_id=1,
            direction="Long",
            entry_date=date(2026, 10, 1 + i),
            actual_risk_pct=1.0,
            realized_r=0.0 if i == 0 else -1.0,
            result="BE" if i == 0 else "Lose",
            discipline_entry="followed",
            discipline_management="deviated" if i < 2 else "followed",
            discipline_exit="followed",
            exit_reason="Break-even Stop" if i == 0 else "Stop Loss"
        )
        db.add(ex)
    db.commit()

    run_batch_analysis(db)
    profile = get_continuous_profile(db)
    assert profile["total_trades_analyzed"] >= 1
    assert len(profile["behavioral_patterns"]) >= 1

    # Question 1: Recurring errors
    r1 = chat_with_mentor(db, MentorChatRequest(message="Які помилки повторюються найчастіше?"))
    assert "повторювані" in r1.reply.lower() or "менеджмент" in r1.reply.lower()

    # Question 2: Premature BE
    r2 = chat_with_mentor(db, MentorChatRequest(message="Чи став я рідше переводити позиції в BE?"))
    assert "безубиток" in r2.reply.lower() or "be" in r2.reply.lower()

    # Question 3: Discipline over last 20 trades
    r3 = chat_with_mentor(db, MentorChatRequest(message="Як змінилася моя дисципліна за останні 20 угод?"))
    assert "rolling" in r3.reply.lower() or "дотримання плану" in r3.reply.lower()

    # Question 4: Next process priority
    r4 = chat_with_mentor(db, MentorChatRequest(message="Який один процес варто покращити наступним?"))
    assert "пріоритет" in r4.reply.lower()

def test_deep_dive_cache(test_db_session):
    assert get_deep_dive_cache(999) is None
    dummy = {"idea_id": 999, "instrument": "EURUSD", "strategy_adherence": "high", "analysis_status": "COMPLETED"}
    set_deep_dive_cache(999, dummy)
    cached = get_deep_dive_cache(999)
    assert cached is not None
    assert cached["idea_id"] == 999
    assert cached["strategy_adherence"] == "high"

def test_continuous_intelligence_api_endpoints(test_db_session):
    from fastapi.testclient import TestClient
    from backend.main import app
    from backend.database import get_db

    # Override get_db to use test_db_session
    app.dependency_overrides[get_db] = lambda: test_db_session
    client = TestClient(app)

    try:
        # GET queue
        r_queue = client.get("/api/v1/ai/continuous/queue")
        assert r_queue.status_code == 200
        data_q = r_queue.json()
        assert "total_journal_trades" in data_q
        assert "pending_count" in data_q

        # POST batch
        r_batch = client.post("/api/v1/ai/continuous/batch", json={"batch_size": 5, "user_confirmed_cost": True})
        assert r_batch.status_code == 200
        data_b = r_batch.json()
        assert "status" in data_b

        # GET profile
        r_prof = client.get("/api/v1/ai/continuous/profile")
        assert r_prof.status_code == 200
        data_p = r_prof.json()
        assert "behavioral_patterns" in data_p
        assert "trend_comparison" in data_p
    finally:
        app.dependency_overrides.clear()

def test_quick_model_switch_api_endpoint(test_db_session):
    from fastapi.testclient import TestClient
    from backend.main import app
    from backend.database import get_db

    app.dependency_overrides[get_db] = lambda: test_db_session
    client = TestClient(app)

    try:
        r_switch = client.post("/api/v1/ai/models/quick-switch", json={"model": "gemini-2.5-pro"})
        assert r_switch.status_code == 200
        data = r_switch.json()
        assert data["status"] == "ok"
        assert data["active_model"] == "gemini-2.5-pro"

        # Check status reflects the new model
        r_stat = client.get("/api/v1/ai/status")
        assert r_stat.status_code == 200
        assert r_stat.json()["model"] == "gemini-2.5-pro"
    finally:
        app.dependency_overrides.clear()

