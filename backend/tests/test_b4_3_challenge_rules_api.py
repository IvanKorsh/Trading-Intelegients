import sqlite3
import pytest
from datetime import date
from fastapi.testclient import TestClient
from backend.config import PROD_DB_PATH, settings


def test_01_parameter_4_state_validation(client: TestClient):
    """
    1. Validation of 4-state parameters in API payloads:
    known, unlimited, unknown, not_applicable.
    Rejects invalid states or malformed structures.
    """
    # Valid 4-state payload
    valid_payload = {
        "provider_id": "ftmo",
        "program_id": "standard_100k",
        "phase_id": "step_1",
        "revision_number": 1,
        "effective_from": "2024-01-01",
        "grandfathering_policy": "strictly_grandfathered",
        "verification_status": "draft_unverified",
        "parameters": {
            "profit_target_pct": {"state": "known", "numeric_value": 10.0},
            "max_trading_days": {"state": "unlimited"},
            "ea_allowed": {"state": "known", "boolean_value": True},
            "inactivity_days_limit": {"state": "unknown"},
            "scaling_plan_available": {"state": "not_applicable"},
        },
    }
    resp = client.post("/api/v1/challenge-rules/versions", json=valid_payload)
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["provider_id"] == "ftmo"
    assert data["parameters"]["profit_target_pct"]["state"] == "known"
    assert data["parameters"]["profit_target_pct"]["numeric_value"] == 10.0
    assert data["parameters"]["max_trading_days"]["state"] == "unlimited"
    assert data["parameters"]["ea_allowed"]["boolean_value"] is True
    assert data["parameters"]["inactivity_days_limit"]["state"] == "unknown"
    assert data["parameters"]["scaling_plan_available"]["state"] == "not_applicable"

    # Invalid state rejection
    invalid_state_payload = {
        **valid_payload,
        "revision_number": 2,
        "parameters": {
            "profit_target_pct": {"state": "magic_state", "numeric_value": 10.0},
        },
    }
    bad_resp = client.post("/api/v1/challenge-rules/versions", json=invalid_state_payload)
    assert bad_resp.status_code == 422  # Pydantic validation error


def test_02_draft_lifecycle_create_update_publish(client: TestClient):
    """
    2. Draft creation, draft update, and draft publishing lifecycle.
    """
    create_payload = {
        "provider_id": "mff",
        "program_id": "evaluation",
        "phase_id": "phase_1",
        "revision_number": 1,
        "effective_from": "2024-03-01",
        "grandfathering_policy": "strictly_grandfathered",
        "parameters": {
            "profit_target_pct": {"state": "known", "numeric_value": 8.0},
            "daily_loss_limit_pct": {"state": "known", "numeric_value": 5.0},
        },
    }
    # Create draft
    create_resp = client.post("/api/v1/challenge-rules/versions", json=create_payload)
    assert create_resp.status_code == 201
    created = create_resp.json()
    v_id = created["rule_version_id"]
    assert created["is_published"] is False
    assert created["verification_status"] == "draft_unverified"

    # Update draft
    update_payload = {
        "parameters": {
            "profit_target_pct": {"state": "known", "numeric_value": 7.5},
            "daily_loss_limit_pct": {"state": "known", "numeric_value": 5.0},
        }
    }
    update_resp = client.put(f"/api/v1/challenge-rules/versions/{v_id}", json=update_payload)
    assert update_resp.status_code == 200
    updated = update_resp.json()
    assert updated["parameters"]["profit_target_pct"]["numeric_value"] == 7.5

    # Publish draft (Publication != Verification)
    pub_resp = client.post(f"/api/v1/challenge-rules/versions/{v_id}/publish")
    assert pub_resp.status_code == 200
    published = pub_resp.json()
    assert published["is_published"] is True
    assert published["published_at"] is not None
    assert published["verification_status"] == "draft_unverified"  # Publication does not auto-verify!



def test_03_rejection_of_edits_on_published_version(client: TestClient):
    """
    3. Immutable published versions cannot be modified (HTTP 400).
    """
    # Create and publish a version
    payload = {
        "provider_id": "fundingpips",
        "program_id": "two_step",
        "phase_id": "step_1",
        "revision_number": 1,
        "effective_from": "2024-01-01",
        "parameters": {
            "profit_target_pct": {"state": "known", "numeric_value": 8.0},
        },
    }
    create_resp = client.post("/api/v1/challenge-rules/versions", json=payload)
    assert create_resp.status_code == 201
    v_id = create_resp.json()["rule_version_id"]

    # Publish
    pub_resp = client.post(f"/api/v1/challenge-rules/versions/{v_id}/publish")
    assert pub_resp.status_code == 200

    # Attempt to edit published version
    edit_resp = client.put(
        f"/api/v1/challenge-rules/versions/{v_id}",
        json={"parameters": {"profit_target_pct": {"state": "known", "numeric_value": 10.0}}},
    )
    assert edit_resp.status_code == 400
    assert "immutable" in edit_resp.json()["detail"].lower()

    # Attempt to add source to published version
    src_payload = {
        "source_id": "SRC-001",
        "source_type": "official_faq",
        "source_url": "https://example.com/faq",
    }
    src_resp = client.post(f"/api/v1/challenge-rules/versions/{v_id}/sources", json=src_payload)
    assert src_resp.status_code == 400
    assert "immutable" in src_resp.json()["detail"].lower()


def test_04_duplicate_version_id_rejection(client: TestClient):
    """
    4. Duplicate version ID rejection (HTTP 400).
    """
    payload = {
        "rule_version_id": "ftmo:swing:step_1@v2024.01-r1",
        "provider_id": "ftmo",
        "program_id": "swing",
        "phase_id": "step_1",
        "revision_number": 1,
        "effective_from": "2024-01-01",
        "parameters": {
            "profit_target_pct": {"state": "known", "numeric_value": 10.0},
        },
    }
    resp1 = client.post("/api/v1/challenge-rules/versions", json=payload)
    assert resp1.status_code == 201

    # Re-post same rule_version_id
    resp2 = client.post("/api/v1/challenge-rules/versions", json=payload)
    assert resp2.status_code == 400
    assert "already exists" in resp2.json()["detail"].lower()


def test_05_applicability_evaluation_old_vs_new_account(client: TestClient):
    """
    5. Evaluation of version applicability for old vs new accounts (purchase dates),
    respecting grandfathering policy.
    """
    # Version 1: effective 2023-01-01 to 2023-12-31, strictly grandfathered
    v1_payload = {
        "rule_version_id": "ftmo:std:step_1@v2023-r1",
        "provider_id": "ftmo",
        "program_id": "std",
        "phase_id": "step_1",
        "revision_number": 1,
        "effective_from": "2023-01-01",
        "effective_to": "2023-12-31",
        "grandfathering_policy": "strictly_grandfathered",
        "verification_status": "human_verified",
        "sources": [{"source_id": "SRC-2023", "source_type": "official_contract", "source_url": "https://ftmo.com/terms-2023"}],
        "parameters": {"max_trading_days": {"state": "known", "numeric_value": 30}},
    }
    resp1 = client.post("/api/v1/challenge-rules/versions", json=v1_payload)
    assert resp1.status_code == 201
    client.post(f"/api/v1/challenge-rules/versions/{v1_payload['rule_version_id']}/publish")

    # Version 2: effective 2024-01-01 onwards (no max days, unlimited)
    v2_payload = {
        "rule_version_id": "ftmo:std:step_1@v2024-r2",
        "provider_id": "ftmo",
        "program_id": "std",
        "phase_id": "step_1",
        "revision_number": 2,
        "effective_from": "2024-01-01",
        "grandfathering_policy": "strictly_grandfathered",
        "verification_status": "human_verified",
        "sources": [{"source_id": "SRC-2024", "source_type": "official_announcement", "source_url": "https://ftmo.com/unlimited"}],
        "parameters": {"max_trading_days": {"state": "unlimited"}},
    }
    resp2 = client.post("/api/v1/challenge-rules/versions", json=v2_payload)
    assert resp2.status_code == 201
    client.post(f"/api/v1/challenge-rules/versions/{v2_payload['rule_version_id']}/publish")

    # Evaluation for old account (purchased in 2023) against V2
    eval_old_against_v2 = client.get(
        "/api/v1/challenge-rules/evaluate",
        params={"version_id": "ftmo:std:step_1@v2024-r2", "target_date": "2023-06-15"},
    )
    assert eval_old_against_v2.status_code == 200
    res_old = eval_old_against_v2.json()
    assert res_old["status"] == "not_applicable"
    assert "strict grandfathering" in res_old["reason"].lower()

    # Evaluation for new account (purchased in 2024) against V2
    eval_new_against_v2 = client.get(
        "/api/v1/challenge-rules/evaluate",
        params={"version_id": "ftmo:std:step_1@v2024-r2", "target_date": "2024-02-10"},
    )
    assert eval_new_against_v2.status_code == 200
    res_new = eval_new_against_v2.json()
    assert res_new["status"] == "applicable"


def test_06_unknown_grandfathering_needs_verification(client: TestClient):
    """
    6. Unknown grandfathering policy returns 'needs_verification'.
    """
    v_unknown = {
        "rule_version_id": "firm:prop:step_1@v2024-unk",
        "provider_id": "firm",
        "program_id": "prop",
        "phase_id": "step_1",
        "revision_number": 1,
        "effective_from": "2024-05-01",
        "grandfathering_policy": "unknown_policy",
        "verification_status": "human_verified",
        "sources": [{"source_id": "SRC-FIRM", "source_type": "official_faq", "source_url": "https://firm.com/faq"}],
        "parameters": {"daily_loss_limit_pct": {"state": "known", "numeric_value": 4.0}},
    }
    resp = client.post("/api/v1/challenge-rules/versions", json=v_unknown)
    assert resp.status_code == 201
    client.post(f"/api/v1/challenge-rules/versions/{v_unknown['rule_version_id']}/publish")

    # Evaluate for account created prior to effective date (2024-01-01)
    eval_resp = client.get(
        "/api/v1/challenge-rules/evaluate",
        params={"version_id": "firm:prop:step_1@v2024-unk", "target_date": "2024-01-01"},
    )
    assert eval_resp.status_code == 200
    res = eval_resp.json()
    assert res["status"] == "needs_verification"
    assert "unknown or unspecified" in res["reason"].lower()


def test_07_version_comparison_diff_severity_and_direction(client: TestClient):
    """
    7. Version comparison diff with restriction direction and severity.
    """
    v1_payload = {
        "rule_version_id": "alpha:eval:step_1@v1",
        "provider_id": "alpha",
        "program_id": "eval",
        "phase_id": "step_1",
        "revision_number": 1,
        "effective_from": "2024-01-01",
        "parameters": {
            "daily_loss_limit_pct": {"state": "known", "numeric_value": 5.0},
            "profit_target_pct": {"state": "known", "numeric_value": 8.0},
            "weekend_holding": {"state": "known", "boolean_value": True},
        },
    }
    client.post("/api/v1/challenge-rules/versions", json=v1_payload)

    v2_payload = {
        "rule_version_id": "alpha:eval:step_1@v2",
        "provider_id": "alpha",
        "program_id": "eval",
        "phase_id": "step_1",
        "revision_number": 2,
        "effective_from": "2024-06-01",
        "parameters": {
            # Tightened loss limit: 5% -> 4% (CRITICAL, more restrictive)
            "daily_loss_limit_pct": {"state": "known", "numeric_value": 4.0},
            # Relaxed profit target: 8% -> 7% (MAJOR, less restrictive)
            "profit_target_pct": {"state": "known", "numeric_value": 7.0},
            # Weekend holding prohibited: True -> False (MAJOR, more restrictive)
            "weekend_holding": {"state": "known", "boolean_value": False},
        },
    }
    client.post("/api/v1/challenge-rules/versions", json=v2_payload)

    cmp_resp = client.get(
        "/api/v1/challenge-rules/compare",
        params={"from_version": "alpha:eval:step_1@v1", "to_version": "alpha:eval:step_1@v2"},
    )
    assert cmp_resp.status_code == 200
    cmp_data = cmp_resp.json()
    assert cmp_data["from_rule_version_id"] == "alpha:eval:step_1@v1"
    assert cmp_data["to_rule_version_id"] == "alpha:eval:step_1@v2"
    assert cmp_data["highest_severity"] == "critical"

    diffs = {d["parameter_key"]: d for d in cmp_data["differences"]}
    assert "daily_loss_limit_pct" in diffs
    assert diffs["daily_loss_limit_pct"]["severity"] == "critical"
    assert diffs["daily_loss_limit_pct"]["restriction_direction"] == "more_restrictive"

    assert "profit_target_pct" in diffs
    assert diffs["profit_target_pct"]["severity"] == "major"
    assert diffs["profit_target_pct"]["restriction_direction"] == "less_restrictive"

    assert "weekend_holding" in diffs
    assert diffs["weekend_holding"]["severity"] == "major"
    assert diffs["weekend_holding"]["restriction_direction"] == "more_restrictive"


def test_08_pinned_profile_protection(client: TestClient):
    """
    8. Pinned challenge profile protection and pin toggle.
    """
    # Create account
    acc_resp = client.post(
        "/api/v1/accounts",
        json={
            "name": "Test Prop Account 1",
            "provider": "ftmo",
            "account_type": "challenge",
            "currency": "USD",
        },
    )
    assert acc_resp.status_code == 201
    acc_id = acc_resp.json()["id"]

    # Create rule version
    v_payload = {
        "rule_version_id": "ftmo:pinned_test:step_1@v1",
        "provider_id": "ftmo",
        "program_id": "pinned_test",
        "phase_id": "step_1",
        "revision_number": 1,
        "effective_from": "2024-01-01",
        "parameters": {"profit_target_pct": {"state": "known", "numeric_value": 10.0}},
    }
    v_resp = client.post("/api/v1/challenge-rules/versions", json=v_payload)
    assert v_resp.status_code == 201
    rule_v_id = v_resp.json()["id"]

    # Create profile with is_rule_pinned = True
    prof_payload = {
        "account_id": acc_id,
        "provider_id": "ftmo",
        "program_id": "pinned_test",
        "phase_id": "step_1",
        "account_size": 100000.0,
        "applied_rule_version_id": rule_v_id,
        "is_rule_pinned": True,
    }
    prof_resp = client.post(f"/api/v1/accounts/{acc_id}/challenge-profile", json=prof_payload)
    assert prof_resp.status_code == 201
    assert prof_resp.json()["is_rule_pinned"] is True

    # Check available updates reflects pinned state
    updates_resp = client.get(f"/api/v1/accounts/{acc_id}/challenge-profile/available-updates")
    assert updates_resp.status_code == 200
    assert updates_resp.json()["is_rule_pinned"] is True

    # Unpin profile
    pin_resp = client.post(f"/api/v1/accounts/{acc_id}/challenge-profile/pin", json={"is_rule_pinned": False})
    assert pin_resp.status_code == 200
    assert pin_resp.json()["is_rule_pinned"] is False


def test_09_preservation_of_custom_overrides_across_version_selection(client: TestClient):
    """
    9. Switching rule version preserves custom overrides and merges them cleanly.
    """
    # Create account
    acc_resp = client.post(
        "/api/v1/accounts",
        json={
            "name": "Override Prop Account",
            "provider": "funded",
            "account_type": "challenge",
            "currency": "USD",
        },
    )
    assert acc_resp.status_code == 201
    acc_id = acc_resp.json()["id"]

    # Version 1
    v1_payload = {
        "rule_version_id": "funded:standard:step_1@v1",
        "provider_id": "funded",
        "program_id": "standard",
        "phase_id": "step_1",
        "revision_number": 1,
        "effective_from": "2024-01-01",
        "parameters": {
            "profit_target_pct": {"state": "known", "numeric_value": 8.0},
            "daily_loss_limit_pct": {"state": "known", "numeric_value": 5.0},
            "weekend_holding": {"state": "known", "boolean_value": False},
        },
    }
    v1_res = client.post("/api/v1/challenge-rules/versions", json=v1_payload).json()

    # Version 2
    v2_payload = {
        "rule_version_id": "funded:standard:step_1@v2",
        "provider_id": "funded",
        "program_id": "standard",
        "phase_id": "step_1",
        "revision_number": 2,
        "effective_from": "2024-06-01",
        "parameters": {
            "profit_target_pct": {"state": "known", "numeric_value": 10.0},
            "daily_loss_limit_pct": {"state": "known", "numeric_value": 5.0},
            "weekend_holding": {"state": "known", "boolean_value": True},
        },
    }
    v2_res = client.post("/api/v1/challenge-rules/versions", json=v2_payload).json()

    # Create profile with custom override for weekend_holding
    custom_override = {"weekend_holding": {"state": "known", "boolean_value": True}}
    prof_payload = {
        "account_id": acc_id,
        "provider_id": "funded",
        "program_id": "standard",
        "phase_id": "step_1",
        "account_size": 50000.0,
        "applied_rule_version_id": v1_res["id"],
        "custom_overrides": custom_override,
    }
    prof = client.post(f"/api/v1/accounts/{acc_id}/challenge-profile", json=prof_payload).json()
    assert prof["custom_overrides"]["weekend_holding"]["boolean_value"] is True

    # Applied rules should overlay override
    applied = client.get(f"/api/v1/accounts/{acc_id}/challenge-profile/applied-rules").json()
    assert applied["effective_parameters"]["profit_target_pct"]["numeric_value"] == 8.0
    assert applied["effective_parameters"]["weekend_holding"]["boolean_value"] is True
    assert "weekend_holding" in applied["overridden_keys"]

    # Attempting to switch while pinned without explicit override_pin must be rejected
    rejected_switch = client.post(
        f"/api/v1/accounts/{acc_id}/challenge-profile/select-version",
        json={"rule_version_id": v2_res["id"], "override_pin": False},
    )
    assert rejected_switch.status_code == 400
    assert "pinned" in rejected_switch.json()["detail"].lower()

    # Switch to Version 2 with explicit override_pin and notes
    switch_resp = client.post(
        f"/api/v1/accounts/{acc_id}/challenge-profile/select-version",
        json={"rule_version_id": v2_res["id"], "override_pin": True, "notes": "Trader agreed to new terms"},
    )
    assert switch_resp.status_code == 200
    switched_prof = switch_resp.json()
    # Check that custom_overrides are STRICTLY preserved
    assert switched_prof["custom_overrides"]["weekend_holding"]["boolean_value"] is True
    # Check decision history in notes
    assert "Trader agreed to new terms" in switched_prof["notes"]
    assert "Rule version switched" in switched_prof["notes"]

    # Verify merged applied rules under Version 2
    applied_v2 = client.get(f"/api/v1/accounts/{acc_id}/challenge-profile/applied-rules").json()
    assert applied_v2["applied_rule_version_id"] == v2_res["id"]
    assert applied_v2["effective_parameters"]["profit_target_pct"]["numeric_value"] == 10.0
    assert applied_v2["effective_parameters"]["weekend_holding"]["boolean_value"] is True



def test_11_catalog_filtering_and_version_history(client: TestClient):
    """
    11. Test catalog hierarchy tree, query parameter filtering, and revision history.
    """
    # Create versions for provider "the5ers"
    p1 = {
        "rule_version_id": "the5ers:hyper:phase_1@v1",
        "provider_id": "the5ers",
        "program_id": "hyper",
        "phase_id": "phase_1",
        "revision_number": 1,
        "effective_from": "2024-01-01",
        "parameters": {"profit_target_pct": {"state": "known", "numeric_value": 10.0}},
    }
    p2 = {
        "rule_version_id": "the5ers:hyper:phase_1@v2",
        "provider_id": "the5ers",
        "program_id": "hyper",
        "phase_id": "phase_1",
        "revision_number": 2,
        "effective_from": "2024-06-01",
        "parameters": {"profit_target_pct": {"state": "known", "numeric_value": 8.0}},
    }
    client.post("/api/v1/challenge-rules/versions", json=p1)
    client.post("/api/v1/challenge-rules/versions", json=p2)

    # Test catalog
    cat_resp = client.get("/api/v1/challenge-rules/catalog")
    assert cat_resp.status_code == 200
    cat_data = cat_resp.json()
    providers = {p["provider_id"]: p for p in cat_data["providers"]}
    assert "the5ers" in providers
    the5ers_prog = {pr["program_id"]: pr for pr in providers["the5ers"]["programs"]}
    assert "hyper" in the5ers_prog
    assert len(the5ers_prog["hyper"]["phases"]) >= 1

    # Test filtering by provider
    filter_resp = client.get("/api/v1/challenge-rules/versions", params={"provider_id": "the5ers"})
    assert filter_resp.status_code == 200
    versions = filter_resp.json()
    assert len(versions) == 2
    assert all(v["provider_id"] == "the5ers" for v in versions)

    # Test history
    hist_resp = client.get(f"/api/v1/challenge-rules/versions/{p2['rule_version_id']}/history")
    assert hist_resp.status_code == 200
    history = hist_resp.json()
    assert len(history) == 2
    assert history[0]["revision_number"] == 1
    assert history[1]["revision_number"] == 2


def test_12_confirm_applicability_with_audit_trail(client: TestClient):
    """
    12. Test manual confirmation of applicability with audit note appending.
    """
    # Create account
    acc = client.post(
        "/api/v1/accounts",
        json={"name": "Audit Account", "provider": "ftmo", "account_type": "challenge", "currency": "USD"},
    ).json()

    # Create profile in needs_verification status
    prof = client.post(
        f"/api/v1/accounts/{acc['id']}/challenge-profile",
        json={
            "account_id": acc["id"],
            "provider_id": "ftmo",
            "program_id": "standard",
            "phase_id": "step_1",
            "account_size": 100000.0,
            "applicability_status": "needs_verification",
            "notes": "Initial setup pending audit",
        },
    ).json()
    assert prof["applicability_status"] == "needs_verification"

    # Confirm applicability
    confirm_resp = client.post(
        f"/api/v1/accounts/{acc['id']}/challenge-profile/confirm-applicability",
        json={"notes": "Confirmed with prop firm support ticket #9876"},
    )
    assert confirm_resp.status_code == 200
    confirmed = confirm_resp.json()
    assert confirmed["applicability_status"] == "active_confirmed"
    assert "Confirmed with prop firm support ticket #9876" in confirmed["notes"]
    assert "Initial setup pending audit" in confirmed["notes"]


def test_13_program_mismatch_validation_on_select_version(client: TestClient):
    """
    13. Rejects selecting a version belonging to a different provider/program/phase.
    """
    # Create account and profile for ftmo:standard:step_1
    acc = client.post(
        "/api/v1/accounts",
        json={"name": "Mismatch Account", "provider": "ftmo", "account_type": "challenge", "currency": "USD"},
    ).json()

    client.post(
        f"/api/v1/accounts/{acc['id']}/challenge-profile",
        json={
            "account_id": acc["id"],
            "provider_id": "ftmo",
            "program_id": "standard",
            "phase_id": "step_1",
            "account_size": 100000.0,
        },
    )

    # Create rule version for a different provider "mff:evaluation:step_1"
    diff_v = client.post(
        "/api/v1/challenge-rules/versions",
        json={
            "rule_version_id": "mff:evaluation:step_1@v1",
            "provider_id": "mff",
            "program_id": "evaluation",
            "phase_id": "step_1",
            "revision_number": 1,
            "effective_from": "2024-01-01",
            "parameters": {"profit_target_pct": {"state": "known", "numeric_value": 8.0}},
        },
    ).json()

    # Try to select the mismatched version
    select_resp = client.post(
        f"/api/v1/accounts/{acc['id']}/challenge-profile/select-version",
        json={"rule_version_id": diff_v["id"]},
    )
    assert select_resp.status_code == 400
    assert "does not match account profile" in select_resp.json()["detail"].lower()


def test_14_publication_does_not_auto_verify(client: TestClient):
    """
    14. Publication != Verification.
    Publishing a draft rule version makes it immutable, but does NOT automatically
    upgrade verification_status to human_verified.
    """
    payload = {
        "rule_version_id": "test:pub_no_verify:p1@v1",
        "provider_id": "test",
        "program_id": "pub_no_verify",
        "phase_id": "p1",
        "revision_number": 1,
        "effective_from": "2024-01-01",
        "verification_status": "draft_unverified",
        "parameters": {"profit_target_pct": {"state": "known", "numeric_value": 10.0}},
    }
    create_resp = client.post("/api/v1/challenge-rules/versions", json=payload)
    assert create_resp.status_code == 201

    # Publish
    pub_resp = client.post(f"/api/v1/challenge-rules/versions/{payload['rule_version_id']}/publish")
    assert pub_resp.status_code == 200
    pub_data = pub_resp.json()
    assert pub_data["is_published"] is True
    assert pub_data["verification_status"] == "draft_unverified"  # Strictly preserved!


def test_15_human_verification_requires_sources(client: TestClient):
    """
    15. Setting human_verified status requires at least one official source citation.
    """
    payload = {
        "rule_version_id": "test:verify_src:p1@v1",
        "provider_id": "test",
        "program_id": "verify_src",
        "phase_id": "p1",
        "revision_number": 1,
        "effective_from": "2024-01-01",
        "parameters": {"daily_loss_limit_pct": {"state": "known", "numeric_value": 5.0}},
    }
    client.post("/api/v1/challenge-rules/versions", json=payload)

    # Attempt to verify without sources -> REJECTED
    bad_verify = client.post(
        f"/api/v1/challenge-rules/versions/{payload['rule_version_id']}/verify",
        json={"verification_status": "human_verified", "verified_by": "Auditor Bob"},
    )
    assert bad_verify.status_code == 400
    assert "without at least one source citation" in bad_verify.json()["detail"].lower()

    # Add source to draft
    src_payload = {
        "source_id": "SRC-TERMS-01",
        "source_type": "official_contract",
        "source_url": "https://example.com/terms.pdf",
        "document_clause": "Clause 4.1",
    }
    src_res = client.post(f"/api/v1/challenge-rules/versions/{payload['rule_version_id']}/sources", json=src_payload)
    assert src_res.status_code == 201

    # Now verify -> SUCCESS
    good_verify = client.post(
        f"/api/v1/challenge-rules/versions/{payload['rule_version_id']}/verify",
        json={"verification_status": "human_verified", "verified_by": "Auditor Bob"},
    )
    assert good_verify.status_code == 200
    assert good_verify.json()["verification_status"] == "human_verified"


def test_16_unverified_rules_return_needs_verification(client: TestClient):
    """
    16. Unverified or disputed rules cannot be treated as confirmed applicable facts.
    Applicability evaluation returns needs_verification with low/uncertain confidence.
    """
    payload = {
        "rule_version_id": "test:unverified_rule:p1@v1",
        "provider_id": "test",
        "program_id": "unverified_rule",
        "phase_id": "p1",
        "revision_number": 1,
        "effective_from": "2024-01-01",
        "verification_status": "draft_unverified",
        "parameters": {"daily_loss_limit_pct": {"state": "known", "numeric_value": 5.0}},
    }
    client.post("/api/v1/challenge-rules/versions", json=payload)
    client.post(f"/api/v1/challenge-rules/versions/{payload['rule_version_id']}/publish")

    # Evaluate
    eval_resp = client.get(
        "/api/v1/challenge-rules/evaluate",
        params={"version_id": payload["rule_version_id"], "target_date": "2024-05-01"},
    )
    assert eval_resp.status_code == 200
    eval_data = eval_resp.json()
    assert eval_data["status"] == "needs_verification"
    assert eval_data["confidence"] == "low"
    assert "unverified or disputed" in eval_data["reason"].lower()


def test_17_pinned_rule_requires_explicit_override_confirmation(client: TestClient):
    """
    17. Pinned rule protection: select-version rejects unconfirmed changes with HTTP 400.
    Available updates remains informational and does NOT mutate applied version.
    """
    acc = client.post(
        "/api/v1/accounts",
        json={"name": "Pinned Protection Acc", "provider": "test_pin", "account_type": "challenge", "currency": "USD"},
    ).json()

    v1 = client.post(
        "/api/v1/challenge-rules/versions",
        json={
            "rule_version_id": "test_pin:prog:p1@v1",
            "provider_id": "test_pin",
            "program_id": "prog",
            "phase_id": "p1",
            "revision_number": 1,
            "effective_from": "2024-01-01",
            "parameters": {"profit_target_pct": {"state": "known", "numeric_value": 8.0}},
        },
    ).json()

    v2 = client.post(
        "/api/v1/challenge-rules/versions",
        json={
            "rule_version_id": "test_pin:prog:p1@v2",
            "provider_id": "test_pin",
            "program_id": "prog",
            "phase_id": "p1",
            "revision_number": 2,
            "effective_from": "2024-06-01",
            "parameters": {"profit_target_pct": {"state": "known", "numeric_value": 10.0}},
        },
    ).json()

    # Create profile with is_rule_pinned = True
    prof = client.post(
        f"/api/v1/accounts/{acc['id']}/challenge-profile",
        json={
            "account_id": acc["id"],
            "provider_id": "test_pin",
            "program_id": "prog",
            "phase_id": "p1",
            "account_size": 100000.0,
            "applied_rule_version_id": v1["id"],
            "is_rule_pinned": True,
        },
    ).json()
    assert prof["is_rule_pinned"] is True

    # 1. available-updates must be strictly read-only
    avail_resp = client.get(f"/api/v1/accounts/{acc['id']}/challenge-profile/available-updates")
    assert avail_resp.status_code == 200
    # Applied version remains strictly v1
    curr_prof = client.get(f"/api/v1/accounts/{acc['id']}/challenge-profile").json()
    assert curr_prof["applied_rule_version_id"] == v1["id"]

    # 2. select-version without override_pin must fail
    fail_switch = client.post(
        f"/api/v1/accounts/{acc['id']}/challenge-profile/select-version",
        json={"rule_version_id": v2["id"], "override_pin": False},
    )
    assert fail_switch.status_code == 400
    assert "pinned" in fail_switch.json()["detail"].lower()
    # Still v1
    curr_prof2 = client.get(f"/api/v1/accounts/{acc['id']}/challenge-profile").json()
    assert curr_prof2["applied_rule_version_id"] == v1["id"]

    # 3. select-version with override_pin succeeds and writes audit log
    ok_switch = client.post(
        f"/api/v1/accounts/{acc['id']}/challenge-profile/select-version",
        json={"rule_version_id": v2["id"], "override_pin": True, "notes": "Approved by trader in B4 QA"},
    )
    assert ok_switch.status_code == 200
    assert ok_switch.json()["applied_rule_version_id"] == v2["id"]
    assert "Approved by trader in B4 QA" in ok_switch.json()["notes"]


def test_18_cross_program_comparison_restricted_without_justification(client: TestClient):
    """
    18. Scope validation: Cross-program comparison is forbidden without explicit explanation.
    """
    v_ftmo = client.post(
        "/api/v1/challenge-rules/versions",
        json={
            "rule_version_id": "scope_ftmo:std:p1@v1",
            "provider_id": "scope_ftmo",
            "program_id": "std",
            "phase_id": "p1",
            "revision_number": 1,
            "effective_from": "2024-01-01",
            "parameters": {"profit_target_pct": {"state": "known", "numeric_value": 10.0}},
        },
    ).json()

    v_mff = client.post(
        "/api/v1/challenge-rules/versions",
        json={
            "rule_version_id": "scope_mff:eval:p1@v1",
            "provider_id": "scope_mff",
            "program_id": "eval",
            "phase_id": "p1",
            "revision_number": 1,
            "effective_from": "2024-01-01",
            "parameters": {"profit_target_pct": {"state": "known", "numeric_value": 8.0}},
        },
    ).json()

    # Comparison without allow_cross_program -> REJECTED (HTTP 400)
    cmp_fail = client.get(
        "/api/v1/challenge-rules/compare",
        params={"from_version": v_ftmo["rule_version_id"], "to_version": v_mff["rule_version_id"]},
    )
    assert cmp_fail.status_code == 400
    assert "incompatible program scope" in cmp_fail.json()["detail"].lower()

    # Comparison with allow_cross_program=True but missing explanation -> REJECTED
    cmp_fail2 = client.get(
        "/api/v1/challenge-rules/compare",
        params={
            "from_version": v_ftmo["rule_version_id"],
            "to_version": v_mff["rule_version_id"],
            "allow_cross_program": True,
        },
    )
    assert cmp_fail2.status_code == 400
    assert "cross_program_reason" in cmp_fail2.json()["detail"].lower()

    # Comparison with allow_cross_program=True and explicit documented reason -> SUCCESS
    cmp_ok = client.get(
        "/api/v1/challenge-rules/compare",
        params={
            "from_version": v_ftmo["rule_version_id"],
            "to_version": v_mff["rule_version_id"],
            "allow_cross_program": True,
            "cross_program_reason": "Benchmarking evaluation terms across two prop firms",
        },
    )
    assert cmp_ok.status_code == 200
    data = cmp_ok.json()
    assert data["is_cross_program"] is True
    assert "CROSS-PROGRAM" in data["summary"]


def test_19_published_version_strict_immutability(client: TestClient):
    """
    19. Verify that API blocks all modification routes on published versions.
    """
    v = client.post(
        "/api/v1/challenge-rules/versions",
        json={
            "rule_version_id": "immutable:prog:p1@v1",
            "provider_id": "immutable",
            "program_id": "prog",
            "phase_id": "p1",
            "revision_number": 1,
            "effective_from": "2024-01-01",
            "parameters": {"profit_target_pct": {"state": "known", "numeric_value": 10.0}},
        },
    ).json()

    # Publish
    client.post(f"/api/v1/challenge-rules/versions/{v['rule_version_id']}/publish")

    # 1. Direct parameter edit -> REJECTED
    r1 = client.put(
        f"/api/v1/challenge-rules/versions/{v['rule_version_id']}",
        json={"parameters": {"profit_target_pct": {"state": "known", "numeric_value": 5.0}}},
    )
    assert r1.status_code == 400
    assert "immutable" in r1.json()["detail"].lower()

    # 2. Date edit -> REJECTED
    r2 = client.put(
        f"/api/v1/challenge-rules/versions/{v['rule_version_id']}",
        json={"effective_from": "2025-01-01"},
    )
    assert r2.status_code == 400
    assert "immutable" in r2.json()["detail"].lower()

    # 3. Source attachment -> REJECTED
    r3 = client.post(
        f"/api/v1/challenge-rules/versions/{v['rule_version_id']}/sources",
        json={"source_id": "SRC-VALID-01", "source_type": "official_faq", "source_url": "https://example.com/faq"},
    )
    assert r3.status_code == 400
    assert "immutable" in r3.json()["detail"].lower()




def test_10_zero_mutations_to_production_database(client: TestClient):
    """
    10. Verify that running all API operations has caused ZERO mutations
    to production SQLite (data/trading_v2.db).
    """
    assert PROD_DB_PATH.exists(), f"Production DB must exist at {PROD_DB_PATH}"

    # Read tables and schema in production DB
    conn = sqlite3.connect(f"file:{PROD_DB_PATH.as_posix()}?mode=ro", uri=True)
    try:
        cursor = conn.cursor()
        cursor.execute("PRAGMA integrity_check")
        integrity = cursor.fetchall()
        assert integrity == [("ok",)], f"Production DB integrity failed: {integrity}"

        # Count records in production challenge tables - should NOT have test artifacts
        cursor.execute("SELECT COUNT(*) FROM challenge_rule_versions")
        versions_count = cursor.fetchone()[0]

        cursor.execute("SELECT COUNT(*) FROM account_challenge_profiles")
        profiles_count = cursor.fetchone()[0]

        # No test records should ever appear in production
        cursor.execute("SELECT COUNT(*) FROM challenge_rule_versions WHERE provider_id IN ('ftmo', 'mff', 'fundingpips', 'alpha', 'funded', 'firm')")
        test_leaks = cursor.fetchone()[0]
        assert test_leaks == 0, f"LEAK DETECTED: {test_leaks} test records found in production database!"
    finally:
        conn.close()
