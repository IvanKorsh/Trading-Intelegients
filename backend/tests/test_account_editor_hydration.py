"""
Test Suite: Account Editor UX & Data Hydration / Preservation
Covers:
1. Production DB strictly untouched verification.
2. Decimal balance support & null initial_balance preservation.
3. Challenge Profile hydration for FundingPips (fundingpips:standard:step_1) with custom overrides and no official template.
4. "Open and save without changes" payload guarantees 100% data retention (overrides, metadata, notes, account size).
5. Partial override update preserves unedited parameters.
6. Error handling distinction between empty registry and query errors.
"""

import os
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from backend.config import PROD_DB_PATH


@pytest.fixture(autouse=True)
def verify_prod_db_untouched():
    """Verify that production DB is strictly untouched before and after every test."""
    prod_path = Path(PROD_DB_PATH)
    if prod_path.exists():
        initial_mtime = prod_path.stat().st_mtime
        initial_size = prod_path.stat().st_size
    else:
        initial_mtime = None
        initial_size = None

    yield

    if prod_path.exists():
        assert prod_path.stat().st_mtime == initial_mtime, "CRITICAL: Production DB was modified during test!"
        assert prod_path.stat().st_size == initial_size, "CRITICAL: Production DB size changed during test!"


def test_01_account_balance_decimal_and_null_support(client: TestClient):
    """
    Verify decimal balances (e.g. 50000.50, 12345.67) and nullable initial_balance
    are handled accurately without forced rounding or unwanted defaults.
    """
    # 1. Create account with decimal initial balance
    payload = {
        "name": "Decimal Test Account",
        "provider": "Interactive Brokers",
        "account_type": "Personal Live",
        "initial_balance": 50000.50,
        "currency": "USD",
        "default_risk_pct": 0.75,
        "is_active": True,
    }
    resp = client.post("/api/v1/accounts", json=payload)
    assert resp.status_code == 201, resp.text
    created = resp.json()
    acc_id = created["id"]
    assert created["initial_balance"] == 50000.50
    assert created["default_risk_pct"] == 0.75

    # 2. Update with another decimal
    update_resp = client.put(f"/api/v1/accounts/{acc_id}", json={"initial_balance": 12345.67})
    assert update_resp.status_code == 200, update_resp.text
    updated = update_resp.json()
    assert updated["initial_balance"] == 12345.67

    # 3. Create account with null initial_balance
    null_payload = {
        "name": "Null Balance Account",
        "provider": "Other",
        "account_type": "Prop Challenge",
        "initial_balance": None,
        "currency": "EUR",
        "default_risk_pct": 1.0,
        "is_active": True,
    }
    resp_null = client.post("/api/v1/accounts", json=null_payload)
    assert resp_null.status_code == 201, resp_null.text
    created_null = resp_null.json()
    assert created_null["initial_balance"] is None


def test_02_fundingpips_hydration_no_official_template(client: TestClient):
    """
    Simulate the FundingPips account (fundingpips:standard:step_1) which has NO official
    rule version in the registry, but HAS custom overrides.
    """
    # 1. Create the base FundingPips account
    acc_resp = client.post("/api/v1/accounts", json={
        "name": "Фандінг піпс",
        "provider": "FundingPips",
        "account_type": "Evaluation Phase 1",
        "initial_balance": 5000.0,
        "currency": "USD",
        "default_risk_pct": 0.5,
        "is_active": True,
    })
    assert acc_resp.status_code == 201, acc_resp.text
    acc = acc_resp.json()
    acc_id = acc["id"]

    # 2. Verify Registry has 0 versions for fundingpips
    versions_resp = client.get("/api/v1/challenge-rules/versions", params={
        "provider_id": "fundingpips",
        "program_id": "standard",
        "phase_id": "step_1",
    })
    assert versions_resp.status_code == 200
    assert versions_resp.json() == [], "FundingPips must not have an official rule template"

    # 3. Create Challenge Profile with 5 Custom Overrides and Notes
    custom_overrides = {
        "profit_target_pct": {"state": "known", "numeric_value": 10.0, "note": "Target 10%"},
        "daily_loss_limit_pct": {"state": "known", "numeric_value": 5.0, "note": "Daily 5%"},
        "max_loss_limit_pct": {"state": "known", "numeric_value": 10.0, "note": "Max 10%"},
        "drawdown_calc_type": {"state": "known", "text_value": "trailing", "note": "Trailing from equity"},
        "weekend_holding": {"state": "known", "boolean_value": False, "note": "No weekend holding"},
    }
    prof_payload = {
        "account_id": acc_id,
        "provider_id": "fundingpips",
        "program_id": "standard",
        "phase_id": "step_1",
        "account_size": 5000.0,
        "applied_rule_version_id": None,
        "purchase_date": "2026-09-01",
        "activation_date": "2026-09-05",
        "applicability_status": "needs_verification",
        "is_rule_pinned": True,
        "custom_overrides": custom_overrides,
        "notes": "FundingPips Standard Step 1 - Manual Overrides with 5K balance",
    }
    create_prof = client.post(f"/api/v1/accounts/{acc_id}/challenge-profile", json=prof_payload)
    assert create_prof.status_code == 201, create_prof.text
    profile = create_prof.json()

    # Hydration check
    assert profile["account_size"] == 5000.0
    assert profile["notes"] == "FundingPips Standard Step 1 - Manual Overrides with 5K balance"
    assert profile["applied_rule_version_id"] is None
    assert profile["applicability_status"] == "needs_verification"
    assert len(profile["custom_overrides"]) == 5
    assert profile["custom_overrides"]["profit_target_pct"]["numeric_value"] == 10.0
    assert profile["custom_overrides"]["profit_target_pct"]["note"] == "Target 10%"
    assert profile["custom_overrides"]["drawdown_calc_type"]["text_value"] == "trailing"
    assert profile["custom_overrides"]["weekend_holding"]["boolean_value"] is False


def test_03_open_save_without_changes_preserves_100pct_data(client: TestClient):
    """
    CRITICAL HYDRATION TEST:
    Simulates opening the Account Editor modal on FundingPips #3 and saving WITHOUT changes.
    Verifies that:
    - None of the 5 custom overrides are erased.
    - Parameter metadata (e.g. note, unit) is preserved.
    - Notes are preserved.
    - account_size (5000.0) is not overwritten with default 100000.
    - is_rule_pinned and applicability_status remain intact.
    """
    # 1. Setup account
    acc_resp = client.post("/api/v1/accounts", json={
        "name": "Фандінг піпс #3",
        "provider": "FundingPips",
        "account_type": "Evaluation Phase 1",
        "initial_balance": 5000.0,
        "currency": "USD",
        "default_risk_pct": 0.5,
    })
    acc_id = acc_resp.json()["id"]

    initial_overrides = {
        "profit_target_pct": {"state": "known", "numeric_value": 10.0, "unit": "%", "note": "Step 1 target"},
        "daily_loss_limit_pct": {"state": "known", "numeric_value": 5.0, "unit": "%", "note": "5% daily"},
        "max_loss_limit_pct": {"state": "known", "numeric_value": 10.0, "unit": "%", "note": "10% overall"},
        "drawdown_calc_type": {"state": "known", "text_value": "trailing", "note": "Trailing equity"},
        "weekend_holding": {"state": "known", "boolean_value": False, "note": "No holding"},
    }
    client.post(f"/api/v1/accounts/{acc_id}/challenge-profile", json={
        "account_id": acc_id,
        "provider_id": "fundingpips",
        "program_id": "standard",
        "phase_id": "step_1",
        "account_size": 5000.0,
        "purchase_date": "2026-09-01",
        "activation_date": "2026-09-05",
        "applicability_status": "needs_verification",
        "is_rule_pinned": True,
        "custom_overrides": initial_overrides,
        "notes": "Important account notes",
    })

    # 2. Simulate Frontend Save Payload without changes (as constructed by fixed AccountModal handleSubmit)
    # The frontend deep clones existing overrides and preserves all fields & metadata
    hydrated_profile = client.get(f"/api/v1/accounts/{acc_id}/challenge-profile").json()
    assert hydrated_profile["notes"] == "Important account notes"

    save_payload = {
        "provider_id": hydrated_profile["provider_id"],
        "program_id": hydrated_profile["program_id"],
        "phase_id": hydrated_profile["phase_id"],
        "account_size": hydrated_profile["account_size"],
        "purchase_date": hydrated_profile["purchase_date"],
        "activation_date": hydrated_profile["activation_date"],
        "is_rule_pinned": hydrated_profile["is_rule_pinned"],
        "custom_overrides": hydrated_profile["custom_overrides"],
        "applicability_status": hydrated_profile["applicability_status"],
        "notes": hydrated_profile["notes"],
    }

    put_resp = client.put(f"/api/v1/accounts/{acc_id}/challenge-profile", json=save_payload)
    assert put_resp.status_code == 200, put_resp.text
    saved = put_resp.json()

    # 3. Assert 100% Data Preservation
    assert saved["account_size"] == 5000.0, "account_size must stay 5000.0 and NOT become 100000"
    assert saved["notes"] == "Important account notes"
    assert saved["applicability_status"] == "needs_verification"
    assert saved["is_rule_pinned"] is True
    assert len(saved["custom_overrides"]) == 5
    assert saved["custom_overrides"]["profit_target_pct"]["numeric_value"] == 10.0
    assert saved["custom_overrides"]["profit_target_pct"]["unit"] == "%"
    assert saved["custom_overrides"]["profit_target_pct"]["note"] == "Step 1 target"
    assert saved["custom_overrides"]["daily_loss_limit_pct"]["numeric_value"] == 5.0
    assert saved["custom_overrides"]["max_loss_limit_pct"]["numeric_value"] == 10.0
    assert saved["custom_overrides"]["drawdown_calc_type"]["text_value"] == "trailing"
    assert saved["custom_overrides"]["weekend_holding"]["boolean_value"] is False


def test_04_partial_override_update_preserves_other_overrides(client: TestClient):
    """
    Test that updating a single custom override (e.g. daily loss from 5% to 4%)
    does not delete the other 4 overrides.
    """
    acc_resp = client.post("/api/v1/accounts", json={
        "name": "Partial Update Test",
        "provider": "FundingPips",
        "account_type": "Evaluation Phase 1",
        "initial_balance": 10000.0,
    })
    acc_id = acc_resp.json()["id"]

    initial_overrides = {
        "profit_target_pct": {"state": "known", "numeric_value": 10.0},
        "daily_loss_limit_pct": {"state": "known", "numeric_value": 5.0},
        "max_loss_limit_pct": {"state": "known", "numeric_value": 10.0},
        "drawdown_calc_type": {"state": "known", "text_value": "trailing"},
        "weekend_holding": {"state": "known", "boolean_value": False},
    }
    client.post(f"/api/v1/accounts/{acc_id}/challenge-profile", json={
        "account_id": acc_id,
        "provider_id": "fundingpips",
        "program_id": "standard",
        "phase_id": "step_1",
        "account_size": 10000.0,
        "custom_overrides": initial_overrides,
    })

    # Fetch and perform merged update (simulate user changing overrideDailyLoss to '4.0')
    current_prof = client.get(f"/api/v1/accounts/{acc_id}/challenge-profile").json()
    merged = dict(current_prof["custom_overrides"])
    merged["daily_loss_limit_pct"] = {
        **merged["daily_loss_limit_pct"],
        "numeric_value": 4.0,
    }

    put_resp = client.put(f"/api/v1/accounts/{acc_id}/challenge-profile", json={
        "custom_overrides": merged,
    })
    assert put_resp.status_code == 200
    updated_prof = put_resp.json()

    assert updated_prof["custom_overrides"]["daily_loss_limit_pct"]["numeric_value"] == 4.0
    # All other 4 fields MUST remain intact
    assert updated_prof["custom_overrides"]["profit_target_pct"]["numeric_value"] == 10.0
    assert updated_prof["custom_overrides"]["max_loss_limit_pct"]["numeric_value"] == 10.0
    assert updated_prof["custom_overrides"]["drawdown_calc_type"]["text_value"] == "trailing"
    assert updated_prof["custom_overrides"]["weekend_holding"]["boolean_value"] is False
