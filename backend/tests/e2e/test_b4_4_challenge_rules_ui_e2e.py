import os
import sys
import time
import shutil
import tempfile
import subprocess
import httpx
from pathlib import Path
from playwright.sync_api import sync_playwright

def wait_for_server(url: str, timeout: float = 20.0):
    start = time.time()
    while time.time() - start < timeout:
        try:
            r = httpx.get(url, timeout=1.0)
            if r.status_code == 200:
                return True
        except Exception:
            time.sleep(0.3)
    raise TimeoutError(f"Server at {url} did not respond within {timeout}s")

def test_b4_4_challenge_rules_ui_e2e():
    """
    E2E Verification for B4.4: Challenge Rules UI:
    1. Isolated SQLite database & backend runtime.
    2. Seed initial verified Rule Version (v1: 10% target, 5% daily loss, 10% max loss, static balance, weekend holding allowed).
    3. Seed newer verified Rule Version (v2: 8% target, 4% daily loss, 8% max loss, static balance, weekend holding prohibited).
    4. Prop Challenge Account creation with Rule Version selection and auto-pinning.
    5. ChallengeRulesCard 4-state badges display (known, unlimited, unknown, not_applicable).
    6. Empty state for non-templated program & custom overrides configuration.
    7. RulesDiffModal: comparison analysis, restriction direction, severity badges, and pinned version override protection.
    8. FullRulesDetailModal: parameter review, source citations, links, audit history.
    9. Personal/non-prop account creation without challenge rules card.
    10. Capture high-res UI screenshots into artifact folder.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="trading_b4_4_qa_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "b4_4_qa.db"
        test_data = temp_dir / "data"
        test_attachments = test_data / "attachments"
        test_backups = test_data / "backups"
        test_attachments.mkdir(parents=True, exist_ok=True)
        test_backups.mkdir(parents=True, exist_ok=True)

        env = os.environ.copy()
        env["DB_PATH"] = str(test_db)
        env["DATA_DIR"] = str(test_data)
        env["ATTACHMENTS_DIR"] = str(test_attachments)
        env["BACKUPS_DIR"] = str(test_backups)
        env["DATABASE_URL"] = f"sqlite:///{test_db.as_posix()}"

        # 1. Run migrations on isolated test database
        mig_res = subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            env=env,
            capture_output=True,
            text=True
        )
        assert mig_res.returncode == 0, f"Alembic migration failed: {mig_res.stderr}"

        port = 8896
        base_url = f"http://127.0.0.1:{port}"

        proc = subprocess.Popen(
            [
                sys.executable,
                "-m", "uvicorn", "backend.main:app",
                "--host", "127.0.0.1",
                "--port", str(port),
                "--no-access-log"
            ],
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE
        )
        wait_for_server(f"{base_url}/api/health")

        client = httpx.Client(base_url=base_url, timeout=15.0)

        # 2. Seed Rule Versions into B4.3 Registry
        # V1: 2026.01-r1
        v1_payload = {
            "rule_version_id": "ftmo:standard:step_1@v2026.01-r1",
            "provider_id": "ftmo",
            "program_id": "standard",
            "phase_id": "step_1",
            "revision_number": 1,
            "effective_from": "2026-01-01",
            "verification_status": "human_verified",
            "parameters": {
                "profit_target_pct": {"state": "known", "numeric_value": 10.0},
                "daily_loss_limit_pct": {"state": "known", "numeric_value": 5.0},
                "max_loss_limit_pct": {"state": "known", "numeric_value": 10.0},
                "drawdown_calc_type": {"state": "known", "text_value": "Static Balance"},
                "weekend_holding": {"state": "known", "boolean_value": True},
                "news_trading_holding": {"state": "known", "boolean_value": True},
                "max_trading_days": {"state": "unlimited"},
                "inactivity_days_limit": {"state": "unknown"}
            },
            "sources": [
                {
                    "source_id": "SRC-FTMO-STD-01",
                    "source_type": "official_faq",
                    "source_url": "https://ftmo.com/en/faq/trading-rules",
                    "document_clause": "Section 4.1 Daily Loss & Profit Target",
                }
            ]
        }
        r_v1 = client.post("/api/v1/challenge-rules/versions", json=v1_payload)
        assert r_v1.status_code == 201, r_v1.text
        v1_data = r_v1.json()
        client.post(f"/api/v1/challenge-rules/versions/{v1_data['rule_version_id']}/publish")

        # V2: 2026.04-r2 (newer revision: stricter daily loss 4%, stricter weekend holding prohibited)
        v2_payload = {
            "rule_version_id": "ftmo:standard:step_1@v2026.04-r2",
            "provider_id": "ftmo",
            "program_id": "standard",
            "phase_id": "step_1",
            "revision_number": 2,
            "effective_from": "2026-04-01",
            "grandfathering_policy": "retroactive_mandatory",
            "verification_status": "human_verified",
            "parameters": {
                "profit_target_pct": {"state": "known", "numeric_value": 8.0},
                "daily_loss_limit_pct": {"state": "known", "numeric_value": 4.0},
                "max_loss_limit_pct": {"state": "known", "numeric_value": 8.0},
                "drawdown_calc_type": {"state": "known", "text_value": "Static Balance"},
                "weekend_holding": {"state": "known", "boolean_value": False},
                "news_trading_holding": {"state": "known", "boolean_value": True},
                "max_trading_days": {"state": "unlimited"},
                "inactivity_days_limit": {"state": "unknown"}
            },
            "sources": [
                {
                    "source_id": "SRC-FTMO-STD-02",
                    "source_type": "official_faq",
                    "source_url": "https://ftmo.com/en/faq/spring-update-2026",
                    "document_clause": "Section 2.3 Weekend Policy Revision",
                }
            ]
        }
        r_v2 = client.post("/api/v1/challenge-rules/versions", json=v2_payload)
        assert r_v2.status_code == 201, r_v2.text
        v2_data = r_v2.json()
        client.post(f"/api/v1/challenge-rules/versions/{v2_data['rule_version_id']}/publish")

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1440, "height": 950})
            page = context.new_page()

            # Navigate to web app (served by FastAPI static dist)
            page.goto(base_url, wait_until="networkidle")
            time.sleep(1)

            # 1. Switch to Accounts Explorer tab
            page.wait_for_selector('button:has-text("Accounts")')
            page.click('button:has-text("Accounts")')
            time.sleep(0.5)

            # 2. Add Account with FTMO Challenge Rules
            page.wait_for_selector('button[data-testid="add-account-btn"]')
            page.click('button[data-testid="add-account-btn"]')
            page.wait_for_selector('div[data-testid="account-modal"]')

            # Fill core account details
            page.fill('[data-testid="account-name-input"]', "FTMO 100k Swing Challenge")
            page.select_option('[data-testid="account-provider-select"]', "FTMO")
            page.select_option('[data-testid="account-type-select"]', "Prop Challenge")
            page.fill('[data-testid="account-balance-input"]', "100000")
            page.fill('[data-testid="account-risk-input"]', "0.5")

            # Fill challenge rules section
            page.fill('[data-testid="challenge-program-input"]', "standard")
            page.fill('[data-testid="challenge-phase-input"]', "step_1")
            page.fill('[data-testid="challenge-purchase-date"]', "2026-01-15")
            page.fill('[data-testid="challenge-activation-date"]', "2026-01-16")

            # Wait for version dropdown to load and select v1
            page.wait_for_selector('[data-testid="rule-version-select"]')
            time.sleep(0.5)
            page.select_option('[data-testid="rule-version-select"]', str(v1_data["id"]))

            # Capture screenshot: Account Modal with Prop Challenge setup
            page.screenshot(path=str(artifacts_dir / "02_b4_4_account_modal_challenge_setup.png"))

            # Save account
            page.click('[data-testid="submit-account-btn"]')
            page.wait_for_selector('div[data-testid="account-modal"]', state="hidden")
            time.sleep(1)

            # Verify compact badge is rendered in Accounts Explorer
            badge_selector = "[data-testid^='account-rules-badge-']"
            page.wait_for_selector(badge_selector)
            badge_text = page.locator(badge_selector).first.inner_text()
            assert "FTMO" in badge_text.upper()
            assert "STEP_1" in badge_text.upper()

            # Switch to Workspace -> Accounts to test ChallengeRulesCard
            page.click('[data-testid="workspace-tab-btn"]')
            page.click('[data-testid="workspace-subtab-accounts"]')
            page.click('[data-testid^="workspace-account-card-"]')

            # Verify ChallengeRulesCard is rendered in Workspace Account Detail view
            card_selector = "[data-testid^='challenge-rules-card-']"
            page.wait_for_selector(card_selector)
            
            card_text = page.locator(card_selector).first.inner_text()
            assert "FTMO • STANDARD" in card_text.upper()
            assert "10%" in card_text
            assert "5%" in card_text
            assert "Pinned" in card_text
            assert "Доступна нова редакція" in card_text

            # Capture screenshot: ChallengeRulesCard in Workspace Accounts
            page.screenshot(path=str(artifacts_dir / "01_b4_4_challenge_rules_card_accounts_tab.png"))

            # Return to accounts list for Step 3
            page.click('[data-testid="back-to-accounts-btn"]')
            page.wait_for_selector('[data-testid="workspace-add-account-btn"]')

            # 3. Test Empty State & Custom Overrides with Second Account
            page.click('[data-testid="workspace-add-account-btn"]')
            page.wait_for_selector('div[data-testid="account-modal"]')

            page.fill('[data-testid="account-name-input"]', "Funding Pips 50k Custom")
            page.select_option('[data-testid="account-provider-select"]', "Other")
            page.fill('[data-testid="account-custom-provider"]', "Funding Pips")
            page.select_option('[data-testid="account-type-select"]', "Prop Challenge")
            page.fill('[data-testid="account-balance-input"]', "50000")
            page.fill('[data-testid="account-risk-input"]', "1.0")

            # Set unlisted program and phase
            page.fill('[data-testid="challenge-program-input"]', "two_step_unlisted")
            page.fill('[data-testid="challenge-phase-input"]', "step_1")
            time.sleep(0.5)

            # Verify clean empty state appears with manual custom overrides trigger
            page.wait_for_selector('[data-testid="toggle-custom-overrides-btn"]')
            page.click('[data-testid="toggle-custom-overrides-btn"]')

            # Fill custom overrides
            page.fill('[data-testid="custom-profit-target-input"]', "8")
            page.fill('[data-testid="custom-daily-loss-input"]', "4")
            page.fill('[data-testid="custom-max-loss-input"]', "8")
            page.select_option('[data-testid="custom-drawdown-type-select"]', "trailing")
            page.select_option('[data-testid="custom-weekend-holding-select"]', "false")

            # Capture screenshot: Empty State & Custom Overrides
            page.screenshot(path=str(artifacts_dir / "03_b4_4_account_modal_empty_state_custom_overrides.png"))

            # Save custom account
            page.click('[data-testid="submit-account-btn"]')
            page.wait_for_selector('div[data-testid="account-modal"]', state="hidden")
            time.sleep(1)

            # 4. Test Diff Modal & Pinned Version Override on FTMO Account
            # Click on FTMO account card to open its detail view
            page.locator('h4:has-text("FTMO 100k Swing Challenge")').first.click()
            page.wait_for_selector('[data-testid^="challenge-rules-card-"]')

            # Click "Переглянути diff"
            page.locator('button:has-text("Переглянути diff")').first.click()
            page.wait_for_selector('[data-testid="rules-diff-modal"]')
            time.sleep(0.5)

            diff_text = page.locator('[data-testid="rules-diff-modal"]').inner_text()
            assert "ftmo:standard:step_1@v2026.01-r1" in diff_text
            assert "ftmo:standard:step_1@v2026.04-r2" in diff_text
            assert "Суворіше" in diff_text

            # Verify apply button is disabled initially due to pinned protection
            apply_btn = page.locator('[data-testid="apply-rule-version-btn"]')
            assert apply_btn.is_disabled()

            # Confirm override pin and add audit note
            page.check('[data-testid="confirm-override-pin-checkbox"]')
            page.fill('[data-testid="switch-notes-input"]', "Approved Q2 2026 rule update after prop email announcement")

            # Apply button is now enabled
            assert not apply_btn.is_disabled()

            # Capture screenshot: Rules Diff Modal with pinned override
            page.screenshot(path=str(artifacts_dir / "04_b4_4_rules_diff_modal_pinned_override.png"))

            # Apply update
            apply_btn.click()
            page.wait_for_selector('[data-testid="rules-diff-modal"]', state="hidden")
            time.sleep(1)

            # 5. Verify Update Applied: banner gone and applied version slug updated
            ftmo_card = page.locator('[data-testid^="challenge-rules-card-"]').first
            ftmo_text = ftmo_card.inner_text()
            assert "ftmo:standard:step_1@v2026.04-r2" in ftmo_text
            assert "Доступна нова редакція" not in ftmo_text

            # 6. Test Full Rules Detail Modal
            ftmo_card.locator('button:has-text("Всі деталі правил")').click()
            page.wait_for_selector('[data-testid="full-rules-detail-modal"]')
            time.sleep(0.5)

            full_text = page.locator('[data-testid="full-rules-detail-modal"]').inner_text()
            assert "SRC-FTMO-STD-02" in full_text
            assert "Section 2.3 Weekend Policy Revision" in full_text
            assert "Approved Q2 2026 rule update after prop email announcement" in full_text

            # Capture screenshot: Full Rules Detail Modal
            page.screenshot(path=str(artifacts_dir / "05_b4_4_full_rules_detail_modal.png"))

            # Close modal
            page.click('[data-testid="close-full-rules-modal-btn"]')
            page.wait_for_selector('[data-testid="full-rules-detail-modal"]', state="hidden")
            time.sleep(0.5)

            # Return to accounts list
            page.click('[data-testid="back-to-accounts-btn"]')
            page.wait_for_selector('[data-testid="workspace-add-account-btn"]')

            # 7. Test Personal Account Isolation (No Challenge Rules Card)
            page.click('[data-testid="workspace-add-account-btn"]')
            page.wait_for_selector('div[data-testid="account-modal"]')

            page.fill('[data-testid="account-name-input"]', "Personal Spot Vault")
            page.select_option('[data-testid="account-provider-select"]', "Binance")
            page.select_option('[data-testid="account-type-select"]', "Personal Live")
            page.fill('[data-testid="account-balance-input"]', "25000")
            page.fill('[data-testid="account-risk-input"]', "1.0")

            # Check that enable-challenge checkbox is UNCHECKED for Personal Live
            enable_checkbox = page.locator('[data-testid="enable-challenge-checkbox"]')
            assert not enable_checkbox.is_checked()

            # Save personal account
            page.click('[data-testid="submit-account-btn"]')
            page.wait_for_selector('div[data-testid="account-modal"]', state="hidden")
            time.sleep(1)

            # Verify Personal Spot Vault appears in the accounts list with no Challenge card
            assert page.locator('span:has-text("Personal Spot Vault")').is_visible()
            assert page.locator('span:has-text("Власний рахунок: без челендж-лімітів")').is_visible()

            # Capture screenshot: Accounts overview showing all accounts
            page.screenshot(path=str(artifacts_dir / "06_b4_4_accounts_tab_summary_with_personal.png"))

            browser.close()

    finally:
        # Terminate backend process
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
        # Clean up isolated temp directory
        shutil.rmtree(temp_dir, ignore_errors=True)

if __name__ == "__main__":
    test_b4_4_challenge_rules_ui_e2e()
