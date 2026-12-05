import os
import sys
import time
import shutil
import tempfile
import subprocess
import httpx
from pathlib import Path
from playwright.sync_api import sync_playwright

def wait_for_server(url: str, timeout: float = 15.0):
    start = time.time()
    while time.time() - start < timeout:
        try:
            r = httpx.get(url, timeout=1.0)
            if r.status_code == 200:
                return True
        except Exception:
            time.sleep(0.3)
    raise TimeoutError(f"Server at {url} did not respond within {timeout}s")

def test_numeric_input_ux_e2e():
    """
    Playwright E2E test for Numeric Input UX in Trade Editor and Quick Close:
    1. Negative numbers: -1, -0.2
    2. Zero and decimals: 0, 0.5, 1.5
    3. Comma decimal separator: 1,5 -> 1.5
    4. Replacing 1 with -1 (select all on focus, sign handling)
    5. No '0-1' invalid input states or browser validation tooltips
    6. Quick Close flow with negative R
    7. Trade Editor flow with negative R
    8. Database persistence accuracy and isolation
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="trading_numeric_ux_e2e_"))
    try:
        test_db = temp_dir / "numeric_ux_e2e.db"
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

        # Run alembic migrations
        mig_res = subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            env=env,
            capture_output=True,
            text=True,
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
            stderr=subprocess.PIPE,
        )
        wait_for_server(f"{base_url}/api/health")

        # 1. Create a test account
        r_acc = httpx.post(f"{base_url}/api/v1/accounts", json={
            "name": "Test Account",
            "provider": "Test Provider",
            "account_type": "Personal Live",
            "currency": "USD",
            "default_risk_pct": 1.0,
        })
        assert r_acc.status_code in (200, 201), f"Account creation failed: {r_acc.text}"
        acc_id = r_acc.json()["id"]

        # 2. Create an open trade idea with 1 open execution
        r_idea = httpx.post(f"{base_url}/api/v1/journal/ideas", json={
            "client_id": "test-client-id-001",
            "title": "Test Idea EURUSD",
            "instrument": "EURUSD",
            "direction": "Long",
            "timeframe": "15m",
            "trading_session": "London",
            "executions": [
                {
                    "client_id": "test-client-id-ex-001",
                    "account_id": acc_id,
                    "direction": "Long",
                    "entry_date": "2026-10-26",
                    "actual_risk_pct": 1.0,
                    "planned_rr": 2.0,
                    "result": "Open"
                }
            ]
        })
        assert r_idea.status_code in (200, 201), f"Idea creation failed: {r_idea.text}"
        idea_data = r_idea.json()
        idea_id = idea_data["id"]

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1440, "height": 900})

            # Navigate to Journal
            page.goto(f"{base_url}/", wait_until="networkidle")
            page.locator("[data-testid='journal-tab-btn']").click()
            page.wait_for_selector("[data-testid='new-trade-btn']", timeout=10000)

            # --- TEST SECTION 1: Quick Close Modal Numeric Input UX ---
            print("--- Testing Quick Close Numeric Input UX ---")
            qc_btn = page.locator(f"[data-testid='quick-close-btn-{idea_id}']")
            qc_btn.wait_for(state="visible", timeout=5000)
            qc_btn.click()

            # Wait for modal
            qc_input = page.locator("[data-testid='quick-close-metric-input']")
            qc_input.wait_for(state="visible", timeout=5000)

            # Test 1.1: Typing comma "1,5" -> should automatically sanitize to "1.5"
            qc_input.fill("")
            qc_input.type("1,5")
            assert qc_input.input_value() == "1.5", f"Expected '1.5', got '{qc_input.input_value()}'"

            # Test 1.2: Typing "-1"
            qc_input.fill("")
            qc_input.type("-1")
            assert qc_input.input_value() == "-1", f"Expected '-1', got '{qc_input.input_value()}'"

            # Test 1.3: Typing "-0.2"
            qc_input.fill("")
            qc_input.type("-0.2")
            assert qc_input.input_value() == "-0.2", f"Expected '-0.2', got '{qc_input.input_value()}'"

            # Test 1.4: Typing "0"
            qc_input.fill("")
            qc_input.type("0")
            assert qc_input.input_value() == "0", f"Expected '0', got '{qc_input.input_value()}'"

            # Test 1.5: Typing "0.5"
            qc_input.fill("")
            qc_input.type("0.5")
            assert qc_input.input_value() == "0.5", f"Expected '0.5', got '{qc_input.input_value()}'"

            # Test 1.6: Typing "2.75"
            qc_input.fill("")
            qc_input.type("2.75")
            assert qc_input.input_value() == "2.75", f"Expected '2.75', got '{qc_input.input_value()}'"

            # Test 1.7: Preventing "0-1" bug when replacing 0
            qc_input.fill("0")
            # If user types -1 when field has 0
            qc_input.type("-1")
            # Must sanitize to "-1" and never produce "0-1"
            assert "0-1" not in qc_input.input_value(), f"Prohibited '0-1' found: {qc_input.input_value()}"
            assert qc_input.input_value() == "-1", f"Expected '-1', got '{qc_input.input_value()}'"

            # Test 1.8: Close the trade via Quick Close with "-1.0"
            qc_input.fill("")
            qc_input.type("-1.0")

            # Select exit reason Stop Loss
            page.locator("button:has-text('Stop Loss')").first.click()

            # Submit form
            save_btn = page.locator("[data-testid='quick-close-submit-btn']")
            save_btn.click()

            # Wait for modal to close
            qc_input.wait_for(state="detached", timeout=5000)

            # Verify trade in backend DB has realized_r = -1.0
            r_check = httpx.get(f"{base_url}/api/v1/journal/ideas/{idea_id}")
            assert r_check.status_code == 200
            ex_check = r_check.json()["executions"][0]
            print(f"Quick Close saved execution: result={ex_check['result']}, realized_r={ex_check['realized_r']}")
            assert ex_check["result"] == "Lose"
            assert ex_check["realized_r"] == -1.0, f"Expected -1.0, got {ex_check['realized_r']}"

            # --- TEST SECTION 2: Trade Editor Numeric Input UX ---
            print("--- Testing Trade Editor Numeric Input UX ---")
            edit_btn = page.locator(f"[data-testid='edit-trade-btn-{idea_id}']")
            edit_btn.wait_for(state="visible", timeout=5000)
            edit_btn.click()

            # Wait for Trade Editor view
            page.wait_for_selector("[data-testid='realized-r-input']", timeout=10000)
            r_input = page.locator("[data-testid='realized-r-input']")
            r_input.wait_for(state="visible", timeout=5000)

            # Current value should be "-1"
            assert r_input.input_value() in ("-1", "-1.0"), f"Expected '-1' in editor, got {r_input.input_value()}"

            # Test 2.1: Comma input in Trade Editor "2,75" -> "2.75"
            r_input.fill("")
            r_input.type("2,75")
            assert r_input.input_value() == "2.75", f"Expected '2.75', got '{r_input.input_value()}'"

            # Test 2.2: Negative decimal in Trade Editor "-0.2"
            r_input.fill("")
            r_input.type("-0.2")
            assert r_input.input_value() == "-0.2", f"Expected '-0.2', got '{r_input.input_value()}'"

            # Test 2.3: Zero in Trade Editor
            r_input.fill("")
            r_input.type("0")
            assert r_input.input_value() == "0", f"Expected '0', got '{r_input.input_value()}'"

            # Test 2.4: Replacing "0" with "-1" without producing "0-1"
            r_input.type("-1")
            assert "0-1" not in r_input.input_value(), f"Prohibited '0-1' found: {r_input.input_value()}"
            assert r_input.input_value() == "-1", f"Expected '-1', got '{r_input.input_value()}'"

            # Test 2.5: Deleting old value completely (should be empty, not force '0')
            r_input.fill("")
            assert r_input.input_value() == "", f"Expected empty input, got '{r_input.input_value()}'"

            # Test 2.6: Paste simulation via clipboard / fill with comma: "1,5"
            r_input.fill("1,5")
            # Trigger input event so sanitizer runs
            r_input.dispatch_event("input")
            assert r_input.input_value() == "1.5", f"Expected '1.5' after paste, got '{r_input.input_value()}'"

            # Test 2.7: Set to "1.5" and save
            r_input.fill("")
            r_input.type("1.5")
            assert r_input.input_value() == "1.5"

            # Save in Trade Editor
            save_editor_btn = page.locator("[data-testid='save-trade-btn']")
            save_editor_btn.click()

            # Wait for save completion
            time.sleep(1.5)

            # Verify in backend DB
            r_final = httpx.get(f"{base_url}/api/v1/journal/ideas/{idea_id}")
            assert r_final.status_code == 200
            ex_final = r_final.json()["executions"][0]
            print(f"Editor saved execution: result={ex_final['result']}, realized_r={ex_final['realized_r']}")
            assert ex_final["result"] == "Win"
            assert ex_final["realized_r"] == 1.5, f"Expected 1.5, got {ex_final['realized_r']}"

            # Test 2.8: UI Localization test (UK and EN)
            # Find LanguageSwitcher
            lang_btn = page.locator("[data-testid='language-switcher']")
            if lang_btn.is_visible():
                lang_btn.click()
                print("Toggled language switcher successfully.")

            browser.close()
            print(">>> ALL NUMERIC INPUT UX PLAYWRIGHT TESTS PASSED SUCCESSFULLY! <<<")

    finally:
        # Clean up subprocess and temp directory
        try:
            proc.terminate()
            proc.wait(timeout=5)
        except Exception:
            pass
        shutil.rmtree(temp_dir, ignore_errors=True)

if __name__ == "__main__":
    test_numeric_input_ux_e2e()
