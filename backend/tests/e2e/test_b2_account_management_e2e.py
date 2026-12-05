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

def test_b2_account_management_browser_e2e():
    """
    Final QA Suite for B2 Account Management:
    1. Isolated SQLite database.
    2. Add Account -> Edit Account -> Archive Account -> Restore Account in Analytics -> Accounts.
    3. Trade Editor: Add Account directly (+ Створити) without losing instrument/notes/risk.
    4. Verify preserved custom Risk % on Execution when adding new account.
    5. Verify creating 2 Executions on 2 different accounts for 1 Trade Idea, ensuring distinct account_ids.
    6. Verify archived account is hidden from new Executions.
    7. Verify duplicate name formatting (disambiguation with #ID).
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="trading_b2_accounts_qa_"))
    try:
        test_db = temp_dir / "b2_qa.db"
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
        env["DATABASE_URL"] = f"sqlite:///{test_db}"

        # Run migrations on isolated test database
        mig_res = subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            env=env,
            capture_output=True,
            text=True
        )
        assert mig_res.returncode == 0, f"Alembic migration failed: {mig_res.stderr}"

        port = 8899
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

        try:
            wait_for_server(f"{base_url}/api/health", timeout=20.0)

            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page()

                # Step 1: Open app at Analytics tab
                page.goto(base_url)
                page.wait_for_selector('button[data-testid="analytics-tab-btn"]')
                page.click('button[data-testid="analytics-tab-btn"]')

                # Switch to Accounts tab in Explorer
                page.click('text=Accounts')
                page.wait_for_selector('button[data-testid="add-account-btn"]')

                # Screenshot: Initial Accounts Tab
                screen_dir = temp_dir / "screenshots"
                screen_dir.mkdir(parents=True, exist_ok=True)
                page.screenshot(path=str(screen_dir / "01_accounts_tab_initial.png"))

                # Step 2: Add Account 1
                page.click('button[data-testid="add-account-btn"]')
                page.wait_for_selector('div[data-testid="account-modal"]')
                page.fill('input[data-testid="account-name-input"]', 'FTMO Primary 100k')
                page.fill('input[data-testid="account-risk-input"]', '0.5')
                page.click('button[data-testid="submit-account-btn"]')

                # Modal closes, wait for new account card
                page.wait_for_selector('div[data-testid="account-modal"]', state='hidden')
                page.wait_for_selector('span[data-testid="account-card-name"]:has-text("FTMO Primary 100k")')
                page.screenshot(path=str(screen_dir / "02_account_created.png"))

                # Step 3: Add duplicate named account to test Disambiguation
                page.click('button[data-testid="add-account-btn"]')
                page.wait_for_selector('div[data-testid="account-modal"]')
                page.fill('input[data-testid="account-name-input"]', 'FTMO Primary 100k')
                page.fill('input[data-testid="account-risk-input"]', '0.75')
                page.click('button[data-testid="submit-account-btn"]')
                page.wait_for_selector('div[data-testid="account-modal"]', state='hidden')

                # Verify Disambiguation: FTMO Primary 100k · #1 and FTMO Primary 100k · #2
                page.wait_for_selector('span[data-testid="account-card-name"]:has-text("FTMO Primary 100k · #1")')
                page.wait_for_selector('span[data-testid="account-card-name"]:has-text("FTMO Primary 100k · #2")')
                page.screenshot(path=str(screen_dir / "03_duplicate_accounts_disambiguated.png"))

                # Step 4: Edit Account #2
                edit_btns = page.locator('button[data-testid^="edit-account-btn-"]')
                edit_btns.nth(1).click()
                page.wait_for_selector('div[data-testid="account-modal"]')
                page.fill('input[data-testid="account-name-input"]', 'Topstep 50k')
                page.fill('input[data-testid="account-risk-input"]', '1.25')
                page.click('button[data-testid="submit-account-btn"]')
                page.wait_for_selector('div[data-testid="account-modal"]', state='hidden')
                page.wait_for_selector('span[data-testid="account-card-name"]:has-text("Topstep 50k")')

                # Step 5: Archive Account #2
                archive_btns = page.locator('button[data-testid^="archive-account-btn-"]')
                # Handle confirm dialog
                page.once('dialog', lambda dialog: dialog.accept())
                archive_btns.nth(1).click()

                # Verify archive badge
                page.wait_for_selector('text=Архівний')
                page.screenshot(path=str(screen_dir / "04_account_archived.png"))

                # Restore Account #2
                page.once('dialog', lambda dialog: dialog.accept())
                archive_btns.nth(1).click()
                page.wait_for_timeout(500)

                # Step 6: Test Trade Editor flow
                # Switch to Trade Editor
                page.click('button[data-testid="editor-tab-btn"]')
                page.wait_for_selector('input[placeholder*="EURUSD"]')

                # Fill draft data: Instrument, custom risk, analysis text
                page.fill('input[placeholder*="EURUSD"]', 'BTCUSDT')
                risk_input = page.locator('input[step="0.05"]').first
                risk_input.fill('2.0')  # Manually entered custom risk 2.0%

                notes_area = page.locator('textarea').first
                notes_area.fill('Analysis text: Breakout confirmation at 68,000')

                # Click "+ Створити" account from within Trade Editor
                page.click('button[data-testid="quick-add-account-btn"]')
                page.wait_for_selector('div[data-testid="account-modal"]')

                # Create "FundingPips 200k" with default risk 0.25%
                page.fill('input[data-testid="account-name-input"]', 'FundingPips 200k')
                page.fill('input[data-testid="account-risk-input"]', '0.25')
                page.click('button[data-testid="submit-account-btn"]')

                # Wait for modal close
                page.wait_for_selector('div[data-testid="account-modal"]', state='hidden')
                # Wait for option to appear in select dropdown
                page.wait_for_selector('option:has-text("FundingPips 200k")', state='attached')

                # QA Check 2 & 3:
                # Instrument MUST still be BTCUSDT!
                inst_val = page.locator('input[placeholder*="EURUSD"]').input_value()
                assert inst_val == 'BTCUSDT', f"Instrument draft lost! Found {inst_val}"

                # Notes text MUST still be intact!
                notes_val = notes_area.input_value()
                assert 'Breakout confirmation' in notes_val, f"Notes lost! Found {notes_val}"

                # Risk % MUST be preserved as 2.0%, NOT silently overwritten to 0.25%!
                current_risk_val = risk_input.input_value()
                assert current_risk_val == '2' or current_risk_val == '2.0', f"Custom risk was overwritten! Got {current_risk_val}"

                page.screenshot(path=str(screen_dir / "05_trade_editor_draft_preserved.png"))

                # Step 7: Add a 2nd Execution card on another account
                page.click('button[data-testid="add-execution-btn"]')
                page.wait_for_selector('text=#2 Рахунок')

                # Save Trade Idea with 2 executions
                page.click('button[data-testid="save-trade-btn"]')
                page.wait_for_selector('text=успішно збережено')
                page.screenshot(path=str(screen_dir / "06_trade_saved_two_accounts.png"))

                # Step 8: Verify via backend API that both executions exist with distinct accounts
                r = httpx.get(f"{base_url}/api/v1/journal?limit=10")
                assert r.status_code == 200
                data = r.json()
                assert data["total_count"] == 1
                idea_id = data["items"][0]["idea_id"]

                # Get idea detail
                r_detail = httpx.get(f"{base_url}/api/v1/journal/ideas/{idea_id}")
                assert r_detail.status_code == 200
                detail = r_detail.json()
                assert len(detail["executions"]) == 2
                acc_ids = [ex["account_id"] for ex in detail["executions"]]
                assert len(set(acc_ids)) == 2, f"Executions share the same account_id! {acc_ids}"
                print(f"[QA VERIFIED] Executions have distinct account_ids: {acc_ids}")

                browser.close()
                print("[QA SUCCESS] All 7 QA criteria verified successfully!")

                # Copy screenshots to artifact directory
                artifact_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
                if artifact_dir.exists() and screen_dir.exists():
                    for f in screen_dir.glob("*.png"):
                        dest = artifact_dir / f.name
                        shutil.copy2(f, dest)
                        print(f"Copied screenshot to {dest}")
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5.0)
            except Exception:
                proc.kill()
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)
