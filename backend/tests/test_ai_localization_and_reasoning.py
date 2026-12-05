import os
import json
import pytest
from starlette.testclient import TestClient
from sqlalchemy.orm import Session
from datetime import date

from backend.main import app
from backend.models.trade import TradingIdea, Execution
from backend.models.account import Account
from backend.services.continuous_intelligence_service import (
    _mock_batch_behavioral_analysis,
    _merge_profile_findings,
    translate_ai_report,
    get_continuous_profile,
    run_batch_analysis,
    _get_default_state
)

client = TestClient(app)

@pytest.fixture(autouse=True)
def ensure_mock_provider(monkeypatch, tmp_path):
    # Strictly ensure mock AI provider and isolated continuous intelligence JSON file
    monkeypatch.setenv("AI_PROVIDER", "mock")
    monkeypatch.setenv("APP_ENV", "test")
    test_json = tmp_path / "continuous_intelligence_test.json"
    monkeypatch.setenv("CONTINUOUS_AI_FILE", str(test_json))
    initial_data = _get_default_state()
    initial_data["profile"]["summary"] = "In this batch of 10 trades, plan adherence was tested."
    initial_data["profile"]["behavioral_patterns"] = [
        {
            "name": "Premature Break-Even Shift",
            "type": "confirmed_fact",
            "recurrence_count": 3,
            "sample_size": 10,
            "evidence_idea_ids": [1, 2, 3],
            "trend": "worsening",
            "description": "Stop Loss moved to BE before target was reached."
        },
        {
            "name": "Incomplete Discipline Rating Documentation",
            "type": "documentation_gap",
            "recurrence_count": 4,
            "sample_size": 10,
            "evidence_idea_ids": [4, 5, 6, 7],
            "trend": "stable",
            "description": "Discipline ratings are unrated in 4 setups."
        }
    ]
    initial_data["profile"]["recurring_errors"] = [
        {
            "title": "Premature Break-Even Activation",
            "category": "management",
            "occurrences": 3,
            "recommendation": "Allow price room to reach target without premature intervention."
        }
    ]
    initial_data["profile"]["positive_changes"] = [
        "Consistent risk management on losing trades."
    ]
    initial_data["profile"]["actionable_priorities"] = [
        "Do not move Stop Loss to Break-Even before price reaches at least 1.5R."
    ]
    initial_data["profile"]["language"] = "en"
    initial_data["profile"]["analyzed_source"] = "native"

    with open(test_json, "w", encoding="utf-8") as f:
        json.dump(initial_data, f, indent=2, ensure_ascii=False)

def test_multi_account_execution_not_flagged_as_churn(db_session: Session):
    """
    Requirement 4: Having multiple Executions per Idea is a normal, valid feature
    (e.g. cross-account executions, scale-ins), NOT churn or overtrading.
    """
    # Create an idea with 2 executions on 2 different accounts
    acc1 = Account(name="Personal", provider="Personal", account_type="Personal Live", initial_balance=10000.0)
    acc2 = Account(name="Prop Challenge", provider="FTMO", account_type="Prop Challenge", initial_balance=100000.0)
    db_session.add_all([acc1, acc2])
    db_session.flush()

    idea = TradingIdea(client_id="uuid-idea-test-1", instrument="EURUSD", instrument_category="FX", status="closed")
    db_session.add(idea)
    db_session.flush()

    ex1 = Execution(
        idea_id=idea.id,
        account_id=acc1.id,
        direction="Long",
        result="Win",
        realized_r=2.0,
        actual_risk_pct=1.0,
        discipline_entry="followed",
        discipline_management="followed",
        discipline_exit="followed",
        exit_reason="TP",
        entry_date=date(2026, 10, 1)
    )
    ex2 = Execution(
        idea_id=idea.id,
        account_id=acc2.id,
        direction="Long",
        result="Win",
        realized_r=2.0,
        actual_risk_pct=1.0,
        discipline_entry="followed",
        discipline_management="followed",
        discipline_exit="followed",
        exit_reason="TP",
        entry_date=date(2026, 10, 1)
    )
    db_session.add_all([ex1, ex2])
    db_session.commit()

    ctx = {
        "idea_id": idea.id,
        "executions": [
            {
                "execution_id": ex1.id,
                "account_id": acc1.id,
                "direction": "Long",
                "result": "Win",
                "realized_r": 2.0,
                "discipline_entry": "followed",
                "discipline_management": "followed",
                "discipline_exit": "followed",
                "exit_reason": "TP"
            },
            {
                "execution_id": ex2.id,
                "account_id": acc2.id,
                "direction": "Long",
                "result": "Win",
                "realized_r": 2.0,
                "discipline_entry": "followed",
                "discipline_management": "followed",
                "discipline_exit": "followed",
                "exit_reason": "TP"
            }
        ]
    }

    trends = {
        "rolling_10": {"plan_adherence_pct": 100.0, "winrate": 100.0, "premature_be_rate": 0.0},
        "rolling_50": {"plan_adherence_pct": 100.0},
        "discipline_trajectory": "stable"
    }

    insights_uk = _mock_batch_behavioral_analysis([(idea, ctx)], trends, language="uk")
    # Verify no churn/overtrading patterns were generated
    pattern_names = [p["name"] for p in insights_uk["patterns"]]
    assert not any("churn" in name.lower() or "overtrading" in name.lower() for name in pattern_names)
    assert not any("churn" in e["title"].lower() for e in insights_uk["recurring_errors"])
    # Multi-account execution is recognized positively
    assert any("кількох рахунках" in pos or "Idea #" in pos for pos in insights_uk["positive_changes"])

def test_unrated_discipline_is_documentation_gap_not_confirmed_violation():
    """
    Requirement 5: Unrated discipline is a documentation gap, never an automatic rule breach or confirmed violation.
    """
    idea_unrated = TradingIdea(id=999, client_id="uuid-unrated-999", instrument="GBPUSD", instrument_category="FX", status="closed")
    ctx = {
        "idea_id": 999,
        "executions": [
            {
                "execution_id": 9991,
                "account_id": 1,
                "direction": "Short",
                "result": "Lose",
                "realized_r": -1.0,
                "discipline_entry": "unrated",
                "discipline_management": "unrated",
                "discipline_exit": "unrated",
                "exit_reason": "SL"
            }
        ]
    }
    trends = {
        "rolling_10": {"plan_adherence_pct": None, "winrate": 0.0, "premature_be_rate": 0.0},
        "rolling_50": {"plan_adherence_pct": None},
        "discipline_trajectory": "stable"
    }

    insights_uk = _mock_batch_behavioral_analysis([(idea_unrated, ctx)], trends, language="uk")
    doc_gap_patterns = [p for p in insights_uk["patterns"] if p["type"] == "documentation_gap"]
    assert len(doc_gap_patterns) == 1
    assert "Неповне заповнення оцінки дисципліни" in doc_gap_patterns[0]["name"]
    assert doc_gap_patterns[0]["type"] == "documentation_gap"
    assert doc_gap_patterns[0]["type"] != "confirmed_fact"

def test_merge_profile_findings_preserves_documentation_gap(db_session: Session):
    """
    Requirement 5: Even if evidence count is >= 3, documentation_gap patterns MUST NOT
    be promoted to confirmed_fact!
    """
    current_profile = {
        "behavioral_patterns": [
            {
                "name": "Неповне заповнення оцінки дисципліни",
                "type": "documentation_gap",
                "recurrence_count": 2,
                "evidence_idea_ids": [10, 11]
            }
        ],
        "recurring_errors": []
    }
    new_batch = {
        "patterns": [
            {
                "name": "Неповне заповнення оцінки дисципліни",
                "type": "documentation_gap",
                "recurrence_count": 2,
                "evidence_idea_ids": [12, 13]
            }
        ],
        "recurring_errors": []
    }
    trends = {}
    merged = _merge_profile_findings(current_profile, new_batch, trends, db_session)
    pat = next(p for p in merged["behavioral_patterns"] if p["name"] == "Неповне заповнення оцінки дисципліни")
    assert len(pat["evidence_idea_ids"]) == 4
    # MUST stay documentation_gap!
    assert pat["type"] == "documentation_gap"

def test_language_parameter_controls_future_reports():
    """
    Requirement 2: Future AI reports are generated in the interface's selected language ('uk' -> Ukrainian, 'en' -> English).
    """
    idea = TradingIdea(id=888, client_id="uuid-idea-888", instrument="BTCUSD", instrument_category="Crypto", status="closed")
    ctx = {
        "idea_id": 888,
        "executions": [
            {
                "execution_id": 8881,
                "account_id": 1,
                "direction": "Long",
                "result": "BE",
                "realized_r": 0.0,
                "discipline_entry": "followed",
                "discipline_management": "deviated",
                "discipline_exit": "followed",
                "exit_reason": "Break-even Stop"
            }
        ]
    }
    trends = {
        "rolling_10": {"plan_adherence_pct": 50.0, "winrate": 0.0, "premature_be_rate": 100.0},
        "rolling_50": {"plan_adherence_pct": 50.0},
        "discipline_trajectory": "stable"
    }

    # Ukrainian generation
    uk_res = _mock_batch_behavioral_analysis([(idea, ctx)], trends, language="uk")
    assert "Передчасне переведення в безубиток (BE)" in [p["name"] for p in uk_res["patterns"]]
    assert "Зміщення Stop Loss у BE до досягнення 1R" in [e["title"] for e in uk_res["recurring_errors"]]

    # English generation
    en_res = _mock_batch_behavioral_analysis([(idea, ctx)], trends, language="en")
    assert "Premature Break-Even Shift (BE)" in [p["name"] for p in en_res["patterns"]]
    assert "Moving Stop Loss to BE before reaching 1R" in [e["title"] for e in en_res["recurring_errors"]]

def test_translate_endpoint_on_demand_and_caching(db_session: Session):
    """
    Requirement 3: Never overwrite existing English AI reports in storage.
    Provide explicit on-demand translation cached by (content_type, content_id, language).
    """
    # 1. Check current profile is English
    prof_resp = client.get("/api/v1/ai/continuous/profile?trade_source=native")
    assert prof_resp.status_code == 200
    prof_data = prof_resp.json()
    assert prof_data["language"] == "en"
    assert prof_data["behavioral_patterns"][0]["name"] == "Premature Break-Even Shift"

    # 2. Translate on demand to Ukrainian
    tr_resp = client.post("/api/v1/ai/translate", json={
        "content_type": "continuous_profile",
        "content_id": "profile",
        "target_language": "uk"
    })
    assert tr_resp.status_code == 200
    tr_data = tr_resp.json()
    assert tr_data["from_cache"] is False
    assert tr_data["target_language"] == "uk"
    translated = tr_data["translated_data"]
    assert translated["language"] == "uk"
    assert translated["behavioral_patterns"][0]["name"] == "Передчасне переведення в безубиток (BE)"
    assert translated["recurring_errors"][0]["title"] == "Зміщення Stop Loss у BE до досягнення 1R"

    # 3. Second call should return from cache
    tr_cached_resp = client.post("/api/v1/ai/translate", json={
        "content_type": "continuous_profile",
        "content_id": "profile",
        "target_language": "uk"
    })
    assert tr_cached_resp.status_code == 200
    assert tr_cached_resp.json()["from_cache"] is True

    # 4. Underlying raw profile in storage remains original English
    prof_resp_after = client.get("/api/v1/ai/continuous/profile?trade_source=native")
    assert prof_resp_after.status_code == 200
    assert prof_resp_after.json()["language"] == "en"
    assert prof_resp_after.json()["behavioral_patterns"][0]["name"] == "Premature Break-Even Shift"

def test_trade_source_scoping_and_provenance(db_session: Session):
    """
    Requirement 6: Scope isolation and verification. get_continuous_profile exposes
    analyzed_source to inform the UI if current trade_source filter differs from profile scope.
    """
    prof = get_continuous_profile(db_session, trade_source="imported")
    assert prof["trade_source"] == "imported"
    # The fixture was analyzed on 'native'
    assert prof["analyzed_source"] == "native"
