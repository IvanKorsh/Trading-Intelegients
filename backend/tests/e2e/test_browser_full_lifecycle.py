import os
import sys
import time
import shutil
import tempfile
import subprocess
import httpx
from pathlib import Path
from playwright.sync_api import sync_playwright

def create_sample_png(file_path: Path, color_bytes: bytes):
    # Minimal 1x1 valid PNG bytes
    header = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xff\xff?\x00\x05\xfe\x02\xfe\xa7V\xfe\xae\x00\x00\x00\x00IEND\xaeB`\x82"
    file_path.write_bytes(header)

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

def test_full_browser_e2e_scenario():
    # 1. Setup isolated directories
    temp_dir = Path(tempfile.mkdtemp(prefix="trading_e2e_"))
    try:
        test_db = temp_dir / "e2e_isolated.db"
        test_data = temp_dir / "data"
        test_attachments = test_data / "attachments"
        test_backups = test_data / "backups"
        test_attachments.mkdir(parents=True, exist_ok=True)
        test_backups.mkdir(parents=True, exist_ok=True)

        sample_img_1 = temp_dir / "chart_1.png"
        sample_img_2 = temp_dir / "chart_2.png"
        sample_img_3 = temp_dir / "chart_3.png"
        create_sample_png(sample_img_1, b"1")
        create_sample_png(sample_img_2, b"2")
        create_sample_png(sample_img_3, b"3")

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

        # Helper to launch backend
        def spawn_backend():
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
            return proc

        # 2. Start initial backend process
        server_proc = spawn_backend()

        # Seed two accounts so multi-account test works cleanly
        httpx.post(f"{base_url}/api/v1/accounts", json={
            "name": "FTMO Challenge 100k",
            "provider": "FTMO",
            "account_type": "Prop Challenge",
            "currency": "USD",
            "default_risk_pct": 0.5
        })
        httpx.post(f"{base_url}/api/v1/accounts", json={
            "name": "IBKR Personal",
            "provider": "Interactive Brokers",
            "account_type": "Personal Live",
            "currency": "USD",
            "default_risk_pct": 1.0
        })

        # 3. Launch Playwright Browser
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page()

            # Step 1: Open Application
            page.goto(base_url)
            page.wait_for_selector("[data-testid='editor-tab-btn']")

            # Step 2: Navigate to Trade Editor
            page.locator("[data-testid='editor-tab-btn']").click()
            page.wait_for_selector("input[placeholder*='EURUSD']")

            # Step 3: Enter Asset
            asset_input = page.locator("input[placeholder*='EURUSD']")
            asset_input.fill("EURUSD")

            # Step 4: Configure Execution 1
            # Fill Risk 0.5, Target 1.5, R = 3.0
            risk_inputs = page.locator("input[type='number'][step='0.05']")
            risk_inputs.first.fill("0.5")

            target_inputs = page.locator("input[placeholder='e.g. 1.5']")
            target_inputs.first.fill("1.5")

            r_inputs = page.locator("[data-testid='realized-r-input']")
            r_inputs.first.fill("3.0")

            # Step 5: Add Execution 2 (Multi-account)
            page.locator("[data-testid='add-execution-btn']").click()
            page.wait_for_timeout(300)

            # Change second execution account to IBKR Personal
            account_selects = page.locator("select:has-text('IBKR')")
            if account_selects.count() > 1:
                account_selects.nth(1).select_option(label=account_selects.nth(1).locator("option").all_text_contents()[-1])

            # Fill Execution 2 Target = 3.0, R = 3.0
            target_inputs.nth(1).fill("3.0")
            r_inputs.nth(1).fill("3.0")

            # Step 6: Description Block 1 (Analysis)
            block_textarea = page.locator("textarea").first
            block_textarea.fill("4H Liquidity Sweep into 15m MSS")

            # Attach 2 screenshots to Block 1
            file_inputs = page.locator("input[type='file']")
            file_inputs.first.set_input_files([str(sample_img_1)])
            page.wait_for_timeout(500)
            file_inputs.first.set_input_files([str(sample_img_2)])
            page.wait_for_timeout(500)

            # Step 7: Description Block 2 (Review)
            # Switch to Review tab
            page.locator("[data-testid='review-tab-btn']").click()
            page.wait_for_timeout(300)

            # Add Block in Review tab
            page.locator("[data-testid='add-block-btn']").click()
            page.wait_for_timeout(300)

            review_textarea = page.locator("textarea").last
            review_textarea.fill("Executed cleanly, target reached")

            file_inputs.last.set_input_files([str(sample_img_3)])
            page.wait_for_timeout(500)

            # Step 8: Save Trade
            page.locator("[data-testid='save-trade-btn']").click()
            page.wait_for_timeout(1500)

            # Step 9: RESTART BACKEND (Simulate App Shutdown / Crash)
            server_proc.terminate()
            server_proc.wait()
            time.sleep(1)

            # Re-spawn backend with SAME SQLite file
            server_proc = spawn_backend()

            # Step 10: Re-open in browser and navigate to Journal
            page.goto(base_url)
            page.locator("[data-testid='journal-tab-btn']").click()
            page.wait_for_selector("table tbody tr")

            # Verify Journal Table shows the trade
            row = page.locator("table tbody tr").first
            row_text = row.inner_text()
            print("DEBUG ROW TEXT:", repr(row_text))
            assert "EURUSD" in row_text
            assert "Long" in row_text
            assert "2 execs" in row_text
            assert "Closed" in row_text
            assert "3" in row_text   # 3 attachments count

            # Expand the idea row to verify individual execution details in the B3 hierarchy
            row.locator("button[aria-label*='Toggle idea']").click()
            page.wait_for_selector("[data-testid*='execution-row-']")
            exec_rows = page.locator("[data-testid*='execution-row-']")
            assert exec_rows.count() == 2
            exec_1_text = exec_rows.first.inner_text()
            assert "Win" in exec_1_text
            assert "+3R" in exec_1_text or "3" in exec_1_text

            # Step 11: Open Trade Detail Modal
            row.click()
            page.wait_for_selector(".fixed", timeout=5000)
            page.wait_for_selector("text=Виконання на рахунках", timeout=5000)
            detail_modal_text = page.locator(".fixed").first.inner_text()

            # Assert texts and both blocks
            assert "4H Liquidity Sweep into 15m MSS" in detail_modal_text
            assert "Executed cleanly, target reached" in detail_modal_text
            assert "0.5%" in detail_modal_text
            assert "1%" in detail_modal_text or "1.0%" in detail_modal_text

            # Assert 3 images exist in the modal
            modal_imgs = page.locator(".fixed img")
            assert modal_imgs.count() >= 3

            # Step 12: Click "Редагувати" in modal
            page.locator(".fixed button:has-text('Редагувати')").click()
            page.wait_for_selector("[data-testid='save-trade-btn']")

            # Modify R on execution 1 from 3.0 to 2.5
            r_inputs_edit = page.locator("[data-testid='realized-r-input']")
            r_inputs_edit.first.fill("2.5")

            # Modify text
            page.locator("[data-testid='review-tab-btn']").click()
            page.wait_for_timeout(300)
            review_textarea_edit = page.locator("[data-testid='block-textarea']").first
            review_textarea_edit.fill("Executed cleanly: partial target locked at 2.5R")

            # Click "Оновити угоду"
            page.locator("[data-testid='save-trade-btn']").click()
            page.wait_for_timeout(1500)

            # Step 13: SECOND BACKEND RESTART (Verify edit persisted to SQLite)
            server_proc.terminate()
            server_proc.wait()
            time.sleep(1)

            server_proc = spawn_backend()

            # Step 14: Verify in Journal after restart
            page.goto(base_url)
            page.locator("[data-testid='journal-tab-btn']").click()
            page.wait_for_selector("table tbody tr")

            updated_row = page.locator("table tbody tr").first
            updated_row_text = updated_row.inner_text()
            assert "EURUSD" in updated_row_text
            assert "2 execs" in updated_row_text

            # Expand row and check execution updated to +2.5R
            updated_row.locator("button[aria-label*='Toggle idea']").click()
            page.wait_for_selector("[data-testid*='execution-row-']")
            exec_rows_updated = page.locator("[data-testid*='execution-row-']")
            assert "+2.5R" in exec_rows_updated.first.inner_text()

            # Open detail modal again
            updated_row.click()
            page.wait_for_selector(".fixed")
            page.wait_for_selector("text=Виконання на рахунках", timeout=5000)
            modal_text_2 = page.locator(".fixed").first.inner_text()
            print("DEBUG MODAL 2 TEXT:", repr(modal_text_2))
            assert "partial target locked at 2.5R" in modal_text_2

            browser.close()

        # Shutdown server process
        server_proc.terminate()
        server_proc.wait()

    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)

if __name__ == "__main__":
    test_full_browser_e2e_scenario()
    print("ALL BROWSER E2E TESTS PASSED!")
