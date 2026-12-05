import pytest
from datetime import date
from fastapi.testclient import TestClient

from backend.models.account import Account
from backend.models.challenge_rules import AccountChallengeProfile
from backend.schemas.challenge_rules import RuleDiscoveryStatus, SourceVerificationState
from backend.services.rule_discovery_service import RuleDiscoveryService


@pytest.fixture(autouse=True)
def clean_test_documents():
    RuleDiscoveryService.clear_test_documents()
    yield
    RuleDiscoveryService.clear_test_documents()


def test_01_discover_fundingpips_step1_audited_parameters(client: TestClient):
    """
    1. Verifies audited FundingPips 2-Step Standard Step 1 parameters:
    - Minimum trading days: 3 (NOT 0)
    - Profit target: 8% (current) vs 10% (historical)
    - Discontinuation date of 10% target: July 24, 2026 (2026-07-24)
    - Exact official Help Center URLs (articles 34501809112081, 34504137479441, 51307058233361)
    """
    payload = {
        "provider_id": "FundingPips",
        "program_id": "2-step-standard",
        "phase_id": "step-1",
    }
    resp = client.post("/api/v1/challenge-rules/discover", json=payload)
    assert resp.status_code == 200, resp.text
    data = resp.json()

    assert data["provider_id"] == "FundingPips"
    assert "fundingpips.com" in data["source_domains_queried"]
    assert "help.fundingpips.com" in data["source_domains_queried"]
    assert len(data["editions"]) >= 2

    # Current Edition
    current_ed = next((e for e in data["editions"] if e["is_current"]), None)
    assert current_ed is not None
    assert current_ed["edition_id"] == "fp_2step_step1_current_8pct"
    assert current_ed["effective_from"] == "2026-07-24"

    curr_params = {p["parameter_key"]: p for p in current_ed["parameters"]}
    # AUDIT VERIFICATION: minimum trading days must be 3.0
    assert curr_params["min_trading_days"]["discovered_value"]["numeric_value"] == 3.0
    assert curr_params["min_trading_days"]["discovered_value"]["unit"] == "days"
    assert curr_params["profit_target_pct"]["discovered_value"]["numeric_value"] == 8.0
    assert curr_params["daily_loss_limit_pct"]["discovered_value"]["numeric_value"] == 5.0
    assert curr_params["max_total_drawdown_pct"]["discovered_value"]["numeric_value"] == 10.0
    assert curr_params["drawdown_calc_type"]["discovered_value"]["text_value"] == "static_balance"
    assert curr_params["weekend_holding"]["discovered_value"]["boolean_value"] is True
    assert curr_params["news_trading_allowed"]["discovered_value"]["boolean_value"] is True

    # Check official article URL structure
    assert "34501809112081-2-Step-Standard" in curr_params["profit_target_pct"]["source_url"]
    assert "34504137479441-News-Trading-Weekend-Holding" in curr_params["weekend_holding"]["source_url"]

    # Historical Edition
    hist_ed = next((e for e in data["editions"] if not e["is_current"]), None)
    assert hist_ed is not None
    assert hist_ed["edition_id"] == "fp_2step_step1_historical_10pct"
    # AUDIT VERIFICATION: discontinuation date is 2026-07-24
    assert hist_ed["effective_to"] == "2026-07-24"

    hist_params = {p["parameter_key"]: p for p in hist_ed["parameters"]}
    assert hist_params["profit_target_pct"]["discovered_value"]["numeric_value"] == 10.0
    assert hist_params["min_trading_days"]["discovered_value"]["numeric_value"] == 3.0
    assert "51307058233361-FundingPips-Legacy-Rules" in hist_params["profit_target_pct"]["source_url"]


def test_02_source_unavailable_when_blocked_by_cloudflare(client: TestClient):
    """
    2. Prohibit status VERIFIED when official source is unreachable or blocked by Cloudflare (403):
    - Without mock injection, live HTTP request to help.fundingpips.com returns Cloudflare 403.
    - System must report live_probe_successful = False and live_probe_status = BLOCKED_BY_CLOUDFLARE_403.
    - Parameters must NOT be falsely marked VERIFIED!
    - Explicit warning must inform user that direct live fetch is blocked by Cloudflare.
    """
    resp = client.post(
        "/api/v1/challenge-rules/discover",
        json={"provider_id": "FundingPips", "program_id": "2-step-standard", "phase_id": "step-1"},
    )
    assert resp.status_code == 200
    data = resp.json()

    assert data["live_probe_attempted"] is True
    assert data["live_probe_successful"] is False
    assert "CLOUDFLARE" in data["live_probe_status"] or data["live_probe_status"] == "SOURCE_UNAVAILABLE"

    # Must contain honest warning message about Cloudflare 403
    assert any("Cloudflare" in w or "403" in w for w in data["warning_messages"])

    # None of the parameters can be marked VERIFIED without genuine live doc confirmation!
    for ed in data["editions"]:
        for p in ed["parameters"]:
            assert p["status"] != RuleDiscoveryStatus.VERIFIED.value
            assert p["is_live_verified"] is False


def test_03_genuine_live_verification_with_registered_document(client: TestClient):
    """
    3. Test true LIVE_CONFIRMED & VERIFIED status when official document is accessible and quote matches:
    - Injects genuine document content for 2-Step Standard.
    - Verifies that parameters turn to LIVE_CONFIRMED and is_live_verified is True.
    """
    doc_url = "https://help.fundingpips.com/hc/en-us/articles/34501809112081-2-Step-Standard"
    doc_content = """
    <html>
      <head><title>2-Step Standard — FundingPips Help Center</title></head>
      <body>
        <h1>2-Step Standard Model</h1>
        <p>The profit target for Student (Phase 1) is 8% of the initial account balance.</p>
        <p>The maximum daily loss is 5% based on the previous day's balance or equity, whichever is higher, resetting at 00:00 UTC+3.</p>
        <p>Complete a minimum of 3 trading days per phase to pass the 2-Step Standard evaluation.</p>
        <p>The maximum total drawdown limit is 10% calculated statically from the initial account balance.</p>
        <p>Maximum loss is static from your starting balance and does not trail your profits.</p>
      </body>
    </html>
    """
    RuleDiscoveryService.register_test_document(doc_url, doc_content)

    # 1. Create account with matching 8% target and 3 min trading days
    acc_res = client.post(
        "/api/v1/accounts",
        json={"name": "Live Verified Account", "provider": "FundingPips", "account_type": "Prop Challenge", "initial_balance": 100000.0},
    )
    account_id = acc_res.json()["id"]

    prof_payload = {
        "account_id": account_id,
        "provider_id": "FundingPips",
        "program_id": "2-step-standard",
        "phase_id": "step-1",
        "account_size": 100000.0,
        "custom_overrides": {
            "profit_target_pct": {"state": "known", "numeric_value": 8.0, "unit": "%"},
            "min_trading_days": {"state": "known", "numeric_value": 3.0, "unit": "days"},
        },
    }
    client.post(f"/api/v1/accounts/{account_id}/challenge-profile", json=prof_payload)

    # 2. Discover rules
    resp = client.post(
        "/api/v1/challenge-rules/discover",
        json={"provider_id": "FundingPips", "program_id": "2-step-standard", "phase_id": "step-1", "account_id": account_id},
    )
    assert resp.status_code == 200
    data = resp.json()

    assert data["live_probe_successful"] is True
    current_ed = next(e for e in data["editions"] if e["is_current"])
    p_map = {p["parameter_key"]: p for p in current_ed["parameters"]}

    # Because doc was live-retrieved and quote verified, status is authentically VERIFIED!
    assert p_map["profit_target_pct"]["status"] == "VERIFIED"
    assert p_map["profit_target_pct"]["is_live_verified"] is True
    assert p_map["profit_target_pct"]["source_verification_state"] == SourceVerificationState.LIVE_CONFIRMED.value

    assert p_map["min_trading_days"]["status"] == "VERIFIED"
    assert p_map["min_trading_days"]["is_live_verified"] is True


def test_04_mismatch_detected_when_quote_altered_or_wrong(client: TestClient):
    """
    4. Detects mismatch if document was retrieved but does not contain the required quote:
    - Marks source_verification_state as MISMATCH_DETECTED.
    - Prevents false verification.
    """
    doc_url = "https://help.fundingpips.com/hc/en-us/articles/34501809112081-2-Step-Standard"
    corrupted_content = "<html><body>Some updated page without the expected profit target text.</body></html>"
    RuleDiscoveryService.register_test_document(doc_url, corrupted_content)

    resp = client.post(
        "/api/v1/challenge-rules/discover",
        json={"provider_id": "FundingPips", "program_id": "2-step-standard", "phase_id": "step-1"},
    )
    assert resp.status_code == 200
    current_ed = next(e for e in resp.json()["editions"] if e["is_current"])
    p_map = {p["parameter_key"]: p for p in current_ed["parameters"]}

    assert p_map["profit_target_pct"]["is_live_verified"] is False
    assert p_map["profit_target_pct"]["source_verification_state"] == SourceVerificationState.MISMATCH_DETECTED.value


def test_05_historical_edition_requires_manual_verification(client: TestClient):
    """
    5. Historical edition applicability:
    - Even if account purchase date is before 24.07.2026, the historical edition must be flagged
      with verification_notes explaining that individual contract/invoice proof is required.
    - Status remains UNVERIFIED until user confirms.
    """
    resp = client.post(
        "/api/v1/challenge-rules/discover",
        json={
            "provider_id": "FundingPips",
            "program_id": "2-step-standard",
            "phase_id": "step-1",
            "purchase_date": "2026-05-10",
        },
    )
    assert resp.status_code == 200
    data = resp.json()

    hist_ed = next(e for e in data["editions"] if not e["is_current"])
    assert hist_ed["verification_notes"] is not None
    assert "24.07.2026" in hist_ed["verification_notes"]
    assert hist_ed["overall_status"] == RuleDiscoveryStatus.UNVERIFIED.value


def test_06_evaluation_vs_master_rule_isolation(client: TestClient):
    """
    6. Verifies isolation of Evaluation vs Master rules:
    - Evaluation: weekend holding and news holding allowed.
    - Master: profit target not applicable, news trading restricted to 5-min window (5-hour exemption).
    """
    master_resp = client.post(
        "/api/v1/challenge-rules/discover",
        json={"provider_id": "FundingPips", "program_id": "2-step-standard", "phase_id": "master"},
    )
    assert master_resp.status_code == 200
    master_ed = master_resp.json()["editions"][0]
    p_map = {p["parameter_key"]: p for p in master_ed["parameters"]}

    assert p_map["profit_target_pct"]["discovered_value"]["state"] == "not_applicable"
    assert p_map["news_trading_allowed"]["discovered_value"]["boolean_value"] is False
    assert "5 hours" in p_map["news_trading_allowed"]["proof_quote"]


def test_07_selective_adoption_records_provenance_and_audit(client: TestClient):
    """
    7. Tests selective adoption of audited rules:
    - Preserves unselected overrides.
    - Appends audit notes specifying origin and verification state.
    """
    acc_res = client.post(
        "/api/v1/accounts",
        json={"name": "Adoption Provenance Test", "provider": "FundingPips", "account_type": "Prop Challenge", "initial_balance": 50000.0},
    )
    account_id = acc_res.json()["id"]

    prof_payload = {
        "account_id": account_id,
        "provider_id": "FundingPips",
        "program_id": "2-step-standard",
        "phase_id": "step-1",
        "account_size": 50000.0,
        "custom_overrides": {
            "profit_target_pct": {"state": "known", "numeric_value": 10.0, "unit": "%"},
            "min_trading_days": {"state": "known", "numeric_value": 0.0, "unit": "days"},
            "user_custom_note": {"state": "known", "text_value": "custom_str"},
        },
    }
    client.post(f"/api/v1/accounts/{account_id}/challenge-profile", json=prof_payload)

    # Apply 8% target and 3 min trading days
    apply_res = client.post(
        f"/api/v1/accounts/{account_id}/challenge-profile/apply-discovered",
        json={
            "edition_id": "fp_2step_step1_current_8pct",
            "selected_parameter_keys": ["profit_target_pct", "min_trading_days"],
            "resolve_conflicts": True,
            "notes": "User audited and confirmed against official 3-day minimum and 8% target.",
        },
    )
    assert apply_res.status_code == 200
    apply_data = apply_res.json()
    assert apply_data["applied_parameters_count"] == 2

    overrides = apply_data["updated_overrides"]
    assert overrides["profit_target_pct"]["numeric_value"] == 8.0
    assert overrides["min_trading_days"]["numeric_value"] == 3.0
    assert overrides["user_custom_note"]["text_value"] == "custom_str"

    prof = client.get(f"/api/v1/accounts/{account_id}/challenge-profile").json()
    assert "CURATED_REGISTRY" in prof["notes"]
    assert "User audited and confirmed" in prof["notes"]


def test_08_ssrf_protection_guards(client: TestClient):
    """
    8. SSRF Protection: Loopback and private ranges rejected.
    """
    res = client.post(
        "/api/v1/challenge-rules/discover",
        json={
            "provider_id": "FundingPips",
            "program_id": "2-step-standard",
            "phase_id": "step-1",
            "custom_source_url": "http://127.0.0.1:8000/admin",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert any("prohibited" in w.lower() or "loopback" in w.lower() for w in data["warning_messages"])
