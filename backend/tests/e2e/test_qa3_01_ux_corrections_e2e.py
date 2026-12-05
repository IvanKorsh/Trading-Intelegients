import os
import sys
import time
import shutil
import tempfile
import subprocess
from pathlib import Path
from datetime import datetime
import httpx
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

def test_qa3_01_ux_corrections_e2e():
    """
    Playwright E2E verification of QA3-01:
    1. Date default: Brand new Trading Idea defaults to today's local date (YYYY-MM-DD),
       switching between edit and create resets properly and does not leak past dates.
    2. Bottom Save button: exists below executions, saves trade, shares disabled state.
    3. Idea status visibility: Planned (graphite), In Progress (sky), Closed (green), Missed (amber).
    4. Journal analysis hierarchy: TradeDetailModal shows timeframe badge and clean block grouping.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="trading_qa3_01_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "qa3_01.db"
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

        # 1. Run migrations on isolated test DB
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
                sys.executable, "-m", "uvicorn", "backend.main:app",
                "--host", "127.0.0.1", "--port", str(port)
            ],
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE
        )

        try:
            wait_for_server(f"{base_url}/api/v1/accounts")

            # Seed test accounts and historical trade
            with httpx.Client(base_url=base_url) as client:
                r1 = client.post("/api/v1/accounts", json={
                    "name": "FTMO 100k", "provider": "FTMO",
                    "account_type": "Prop Challenge", "currency": "USD", "default_risk_pct": 0.5
                })
                assert r1.status_code == 201
                acc1_id = r1.json()["id"]

                # Seed historical trade with a date in the past (e.g. 2026-10-10)
                client.post("/api/v1/journal/ideas", json={
                    "client_id": "historical-trade-1",
                    "instrument": "GBPUSD",
                    "title": "Historical Swing Trade",
                    "status": "closed",
                    "executions": [
                        {
                            "account_id": acc1_id,
                            "direction": "Long",
                            "entry_date": "2026-10-10",
                            "exit_date": "2026-10-11",
                            "actual_risk_pct": 0.5,
                            "realized_r": 2.0,
                            "result": "Win"
                        }
                    ],
                    "blocks": [
                        {
                            "section": "analysis",
                            "timeframe": "1D",
                            "order_index": 0,
                            "content": "Daily breaker block confirmation"
                        },
                        {
                            "section": "analysis",
                            "timeframe": None,
                            "order_index": 1,
                            "content": "Legacy block without timeframe"
                        }
                    ]
                })

            today_str = datetime.now().strftime("%Y-%m-%d")

            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page(viewport={"width": 1440, "height": 950})

                page.goto(base_url)

                # -------------------------------------------------------------
                # Requirement 1: Date default for brand new idea
                # -------------------------------------------------------------
                editor_tab = page.locator("[data-testid='editor-tab-btn']")
                editor_tab.wait_for(state="visible", timeout=10000)
                editor_tab.click()

                asset_input = page.locator('input[placeholder*="EURUSD"]')
                asset_input.wait_for(state="visible", timeout=10000)

                date_input = page.locator('input[type="date"]').first
                date_input.wait_for(state="visible", timeout=5000)
                initial_val = date_input.input_value()
                assert initial_val == today_str, f"Brand new idea should have today's date {today_str}, got {initial_val}"

                # -------------------------------------------------------------
                # Requirement 3: Idea status visibility in Trade Editor
                # -------------------------------------------------------------
                # Closed (with default 1 execution and Win/Lose or Unspecified) vs In Progress vs Missed
                # When execution is Unspecified/Closed:
                status_badge = page.locator('[data-testid="idea-status-badge"]')
                status_badge.wait_for(state="visible", timeout=5000)
                badge_text = status_badge.inner_text()
                assert "Closed" in badge_text

                # Switch execution to Open -> should show In Progress (sky)
                result_select = page.locator("select").last
                result_select.select_option("Open")
                page.wait_for_timeout(300)
                assert "In Progress" in status_badge.inner_text()
                badge_class = status_badge.get_attribute("class") or ""
                assert "text-[#7dd3fc]" in badge_class

                # Toggle Missed -> should show Missed (amber)
                missed_btn = page.locator("[data-testid='toggle-missed-btn']")
                missed_btn.click()
                page.wait_for_timeout(300)
                assert "Missed" in status_badge.inner_text()
                badge_class = status_badge.get_attribute("class") or ""
                assert "text-[#fcd34d]" in badge_class

                # Untoggle Missed back
                missed_btn.click()
                page.wait_for_timeout(300)

                # -------------------------------------------------------------
                # Requirement 2: Bottom Save Button below Executions
                # -------------------------------------------------------------
                bottom_save_btn = page.locator("[data-testid='bottom-save-trade-btn']")
                assert bottom_save_btn.is_visible(), "Bottom save button should be visible"

                # Fill instrument and save using bottom save button
                asset_input.fill("EURUSD")

                # Verify top and bottom save buttons are enabled
                top_save_btn = page.locator("[data-testid='save-trade-btn']")
                assert top_save_btn.is_enabled()
                assert bottom_save_btn.is_enabled()

                # Take screenshot of Trade Editor with bottom save button visible
                bottom_save_btn.scroll_into_view_if_needed()
                page.screenshot(path=str(artifacts_dir / "qa3_01_trade_editor_bottom_save.png"))

                # Save trade via bottom save button
                bottom_save_btn.click()
                page.wait_for_timeout(1000)

                # -------------------------------------------------------------
                # Requirement 1: Transitioning from Edit -> New Trade preserves today's date
                # -------------------------------------------------------------
                # Navigate to Journal
                journal_tab = page.locator("[data-testid='journal-tab-btn']")
                journal_tab.click()

                # Find the historical trade row (GBPUSD with 2026-10-10) and click view details
                gbpusd_row = page.locator("tr:has-text('GBPUSD')")
                gbpusd_row.wait_for(state="visible", timeout=10000)
                view_btn = gbpusd_row.locator("button[data-testid^='view-details-btn-']")
                view_btn.click()

                # TradeDetailModal should open
                detail_modal = page.locator("[data-testid='trade-detail-modal']")
                detail_modal.wait_for(state="visible", timeout=10000)

                # -------------------------------------------------------------
                # Requirement 4: Journal analysis hierarchy in TradeDetailModal
                # -------------------------------------------------------------
                # Timeframe "1D" badge should be visible for block 1 (wait for async detail load)
                timeframe_badge = detail_modal.locator("span:has-text('1D')")
                timeframe_badge.wait_for(state="visible", timeout=10000)
                assert timeframe_badge.is_visible(), "Timeframe badge '1D' must be rendered"

                # Check block 1 text
                assert detail_modal.locator("p:has-text('Daily breaker block confirmation')").is_visible()

                # Check legacy block 2 without timeframe renders text cleanly
                assert detail_modal.locator("p:has-text('Legacy block without timeframe')").is_visible()

                # Take screenshot of TradeDetailModal showing timeframe and block hierarchy
                page.screenshot(path=str(artifacts_dir / "qa3_01_trade_detail_modal_timeframe.png"))

                # Click "Редагувати" to edit historical trade #1
                edit_btn = detail_modal.locator("button:has-text('Редагувати')")
                edit_btn.click()

                # Verify we are in edit mode for GBPUSD with date 2026-10-10
                asset_input = page.locator('input[placeholder*="EURUSD"]')
                asset_input.wait_for(state="visible", timeout=5000)
                assert asset_input.input_value() == "GBPUSD"
                date_input = page.locator('input[type="date"]').first
                assert date_input.input_value() == "2026-10-10", "Historical trade must preserve its original date"

                # NOW click "Trade Editor" in top nav to create a new trade
                editor_tab.click()
                page.wait_for_timeout(500)

                # Verify that new trade has TODAY'S date, NOT the past date 2026-10-10!
                asset_input = page.locator('input[placeholder*="EURUSD"]')
                asset_input.wait_for(state="visible", timeout=5000)
                assert asset_input.input_value() == "", "New trade must have clean empty instrument"
                new_date_val = page.locator('input[type="date"]').first.input_value()
                assert new_date_val == today_str, f"After switching from edit to new trade, date must be {today_str}, got {new_date_val}"

                # -------------------------------------------------------------
                # Requirement 3: Journal table status badges
                # -------------------------------------------------------------
                journal_tab.click()
                page.wait_for_timeout(500)

                # Historical GBPUSD was closed Win -> check idea status column
                gbpusd_row = page.locator("tr:has-text('GBPUSD')")
                assert gbpusd_row.locator("span:has-text('Closed')").is_visible()

                screenshot_path = artifacts_dir / "qa3_01_verification_success.png"
                page.screenshot(path=str(screenshot_path))
                print(f"Screenshot saved to {screenshot_path}")

                browser.close()

        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()

    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)

if __name__ == "__main__":
    test_qa3_01_ux_corrections_e2e()
    print("ALL QA3-01 E2E TESTS PASSED SUCCESSFULLY!")
