import os
import sys
import time
import shutil
import tempfile
import subprocess
import httpx
from pathlib import Path
from playwright.sync_api import sync_playwright

ARTIFACT_SCREENSHOTS_DIR = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts")) / "screenshots"

def create_sample_png(file_path: Path):
    # Minimal 1x1 valid PNG bytes
    header = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xff\xff?\x00\x05\xfe\x02\xfe\xa7V\xfe\xae\x00\x00\x00\x00IEND\xaeB`\x82"
    file_path.write_bytes(header)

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

def test_ux_hotfix_batch_02_e2e():
    ARTIFACT_SCREENSHOTS_DIR.mkdir(parents=True, exist_ok=True)
    temp_dir = Path(tempfile.mkdtemp(prefix="ux_hotfix_02_e2e_"))

    try:
        test_db = temp_dir / "ux_hotfix_02.db"
        test_data = temp_dir / "data"
        test_attachments = test_data / "attachments"
        test_backups = test_data / "backups"
        test_attachments.mkdir(parents=True, exist_ok=True)
        test_backups.mkdir(parents=True, exist_ok=True)

        sample_img1 = temp_dir / "exit_chart_ftmo.png"
        sample_img2 = temp_dir / "exit_chart_fundednext.png"
        sample_analysis_img = temp_dir / "analysis_chart.png"
        create_sample_png(sample_img1)
        create_sample_png(sample_img2)
        create_sample_png(sample_analysis_img)

        env = os.environ.copy()
        env["DB_PATH"] = str(test_db)
        env["DATA_DIR"] = str(test_data)
        env["ATTACHMENTS_DIR"] = str(test_attachments)
        env["BACKUPS_DIR"] = str(test_backups)
        env["DATABASE_URL"] = f"sqlite:///{test_db}"

        # Run migrations up to head on test DB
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

        try:
            wait_for_server(f"{base_url}/api/health")

            # 1. Seed Accounts
            r_acc1 = httpx.post(f"{base_url}/api/v1/accounts", json={
                "name": "FTMO Challenge 100k",
                "provider": "FTMO",
                "account_type": "Prop Challenge",
                "currency": "USD",
                "default_risk_pct": 1.0
            })
            assert r_acc1.status_code == 201
            acc1_id = r_acc1.json()["id"]

            r_acc2 = httpx.post(f"{base_url}/api/v1/accounts", json={
                "name": "FundedNext 50k",
                "provider": "FundedNext",
                "account_type": "Prop Funded",
                "currency": "USD",
                "default_risk_pct": 0.5
            })
            assert r_acc2.status_code == 201
            acc2_id = r_acc2.json()["id"]

            # 2. Seed Setup Factors
            r_f1 = httpx.post(f"{base_url}/api/v1/catalogs/factors", json={
                "name": "Liquidity Sweep",
                "category": "Confluence"
            })
            assert r_f1.status_code in (200, 201)
            f1_id = r_f1.json()["id"]

            r_f2 = httpx.post(f"{base_url}/api/v1/catalogs/factors", json={
                "name": "FVG Retest",
                "category": "Entry Model"
            })
            assert r_f2.status_code in (200, 201)
            f2_id = r_f2.json()["id"]

            # 3. Seed an Open trade for Quick Close verification
            r_trade_open = httpx.post(f"{base_url}/api/v1/journal/ideas", json={
                "client_id": "test-e2e-open-idea",
                "instrument": "EURUSD",
                "title": "EURUSD London Open Setup",
                "status": "open",
                "factor_ids": [f1_id, f2_id],
                "executions": [
                    {
                        "account_id": acc1_id,
                        "direction": "Long",
                        "entry_date": "2026-10-18",
                        "entry_time": "09:15:00",
                        "actual_risk_pct": 1.0,
                        "planned_rr": 2.5,
                        "result": "Open"
                    }
                ],
                "blocks": [
                    {
                        "section": "analysis",
                        "timeframe": "15M",
                        "order_index": 0,
                        "content": "Sweep of Asian session low, awaiting displacement higher."
                    }
                ]
            })
            assert r_trade_open.status_code in (200, 201)
            trade_open_id = r_trade_open.json()["id"]

            # 4. Seed a Closed Multi-Account Trade with exit screenshot on each execution
            with open(sample_img1, "rb") as f:
                r_up1 = httpx.post(f"{base_url}/api/v1/attachments/upload", files={"file": ("exit_ftmo.png", f, "image/png")})
            att1_id = r_up1.json()["id"]

            with open(sample_img2, "rb") as f:
                r_up2 = httpx.post(f"{base_url}/api/v1/attachments/upload", files={"file": ("exit_fn.png", f, "image/png")})
            att2_id = r_up2.json()["id"]

            with open(sample_analysis_img, "rb") as f:
                r_up_an = httpx.post(f"{base_url}/api/v1/attachments/upload", files={"file": ("analysis_chart.png", f, "image/png")})
            att_an_id = r_up_an.json()["id"]

            r_trade_multi = httpx.post(f"{base_url}/api/v1/journal/ideas", json={
                "client_id": "test-e2e-multi-exit-idea",
                "instrument": "XAUUSD",
                "title": "Gold High Timeframe Expansion",
                "status": "closed",
                "factor_ids": [f1_id, f2_id],
                "executions": [
                    {
                        "account_id": acc1_id,
                        "direction": "Short",
                        "entry_date": "2026-10-16",
                        "entry_time": "14:30:00",
                        "exit_date": "2026-10-16",
                        "exit_time": "16:45:00",
                        "actual_risk_pct": 1.0,
                        "planned_rr": 3.0,
                        "realized_r": 3.0,
                        "calculated_pnl_pct": 3.0,
                        "result": "Win",
                        "exit_reason": "Take Profit",
                        "discipline_entry": "followed",
                        "discipline_management": "followed",
                        "discipline_exit": "followed",
                        "management_comment": "Full TP hit on FTMO",
                        "exit_attachment_id": att1_id
                    },
                    {
                        "account_id": acc2_id,
                        "direction": "Short",
                        "entry_date": "2026-10-16",
                        "entry_time": "14:30:00",
                        "exit_date": "2026-10-16",
                        "exit_time": "16:00:00",
                        "actual_risk_pct": 0.5,
                        "planned_rr": 3.0,
                        "realized_r": 1.5,
                        "calculated_pnl_pct": 0.75,
                        "result": "Win",
                        "exit_reason": "Manual Exit",
                        "discipline_entry": "followed",
                        "discipline_management": "followed",
                        "discipline_exit": "followed",
                        "management_comment": "Early manual profit take on FundedNext",
                        "exit_attachment_id": att2_id
                    }
                ],
                "blocks": [
                    {
                        "section": "analysis",
                        "timeframe": "4H",
                        "order_index": 0,
                        "content": "Key 4H order block retest with bearish order flow confirmation.",
                        "attachment_ids": [att_an_id]
                    }
                ]
            })
            assert r_trade_multi.status_code in (200, 201)
            trade_multi_id = r_trade_multi.json()["id"]

            # Launch Playwright Tests
            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)

                # ==============================================================
                # TEST 1: Viewport 1366x768 (Standard Laptop) - Quick Close & Compactness
                # ==============================================================
                context_laptop = browser.new_context(viewport={"width": 1366, "height": 768})
                page = context_laptop.new_page()

                page.goto(f"{base_url}/")
                page.wait_for_selector("text=Trading Intelligence", timeout=10000)

                # Navigate to Journal
                page.click('[data-testid="journal-tab-btn"]')
                page.wait_for_selector("text=EURUSD London Open Setup")

                # Screenshot: Journal with Date Presets (BUG-007)
                page.screenshot(path=str(ARTIFACT_SCREENSHOTS_DIR / "01_journal_date_presets_1366x768.png"))

                # Test Date Preset Dropdown: Switch to 7 days
                preset_select = page.locator('[data-testid="date-preset-select"]')
                assert preset_select.is_visible()
                preset_select.select_option("7d")
                page.wait_for_timeout(500)

                # Test Quick Close Button on open trade
                qc_btn = page.locator('button:has-text("Close Trade")').first
                qc_btn.click()

                # Verify Quick Close Modal opens and fits viewport
                page.wait_for_selector('[data-testid="quick-close-modal"]')
                modal_box = page.locator('[data-testid="quick-close-modal"]').bounding_box()
                assert modal_box is not None
                print(f"[E2E] Quick Close Modal Height at 1366x768: {modal_box['height']}px")
                assert modal_box['height'] <= 600, f"Modal height {modal_box['height']}px exceeds compact limit of 600px"

                # Verify Win / Lose / BE pills
                win_btn = page.locator('[data-testid="qc-result-win"]')
                lose_btn = page.locator('[data-testid="qc-result-lose"]')
                be_btn = page.locator('[data-testid="qc-result-be"]')
                assert win_btn.is_visible()
                assert lose_btn.is_visible()
                assert be_btn.is_visible()

                # Click Win pill
                win_btn.click()

                # Verify Exit Reason chips
                tp_chip = page.locator('[data-testid="qc-exit-reason-take-profit"]')
                assert tp_chip.is_visible()
                tp_chip.click()

                # Verify Execution Screenshot dropzone is present
                assert page.locator("text=Скриншот виходу (Execution Documentation)").is_visible()
                # Verify Review block is NOT rendered in Quick Close modal
                assert not page.locator("text=Review & Скриншоти").is_visible()

                # Upload exit screenshot into Quick Close modal
                file_input = page.locator('input[type="file"]')
                file_input.set_input_files(str(sample_img1))
                page.wait_for_selector("text=Прикріплено до виконання", timeout=5000)

                # Screenshot: Quick Close Modal Compact & Complete
                page.screenshot(path=str(ARTIFACT_SCREENSHOTS_DIR / "02_quick_close_modal_compact_1366x768.png"))

                # Submit Quick Close
                submit_qc_btn = page.locator('[data-testid="quick-close-submit-btn"]')
                submit_qc_btn.click()
                page.wait_for_selector('[data-testid="quick-close-modal"]', state="detached", timeout=5000)

                context_laptop.close()

                # ==============================================================
                # TEST 2: Viewport 1920x1080 (Desktop) - Trade Detail & Analytics
                # ==============================================================
                context_desktop = browser.new_context(viewport={"width": 1920, "height": 1080})
                page2 = context_desktop.new_page()

                page2.goto(f"{base_url}/")
                page2.click('[data-testid="journal-tab-btn"]')
                page2.wait_for_selector("text=Gold High Timeframe Expansion")

                # Open Trade Detail Modal for the Multi-Account Trade
                page2.click(f'[data-testid="view-details-btn-{trade_multi_id}"]')
                page2.wait_for_selector('[data-testid="trade-detail-modal"]')

                # Verify Setup Factors prominent badges (BUG-013)
                assert page2.locator(f'[data-testid="factor-badge-{f1_id}"]').is_visible()
                assert page2.locator(f'[data-testid="factor-badge-{f2_id}"]').is_visible()

                # Verify Both Executions render their independent exit screenshots (BUG-008 & BUG-012)
                assert page2.locator("text=Скриншот виходу (Execution)").count() >= 2

                # Screenshot: Trade Detail Modal with Prominent Factors & Exit Screenshots
                page2.screenshot(path=str(ARTIFACT_SCREENSHOTS_DIR / "03_trade_detail_modal_factors_and_exit_screenshots_1920x1080.png"))

                # Close Trade Detail modal
                page2.click('[data-testid="close-detail-modal-btn"]')
                page2.wait_for_selector('[data-testid="trade-detail-modal"]', state="detached")

                # Navigate to Trade Editor (BUG-010 + BUG-011 2-Column BlockEditor)
                page2.click('[data-testid="editor-tab-btn"]')
                page2.wait_for_selector('[data-testid="block-textarea"]')

                # Verify 2-Column BlockEditor: Textarea and Large Prominent Chart Dropzone
                assert page2.locator("text=Додати графік (клік або Drag & Drop)").is_visible()

                # Attach image to block
                block_file_input = page2.locator('input[type="file"]').first
                block_file_input.set_input_files(str(sample_analysis_img))
                page2.wait_for_timeout(1000)

                # Screenshot: Trade Editor with 2-Column BlockEditor
                page2.screenshot(path=str(ARTIFACT_SCREENSHOTS_DIR / "04_trade_editor_2_column_block_editor_1920x1080.png"))

                # Navigate to Analytics Dashboard (BUG-015 + BUG-016)
                page2.click('[data-testid="analytics-tab-btn"]')
                page2.wait_for_selector("text=Overview")

                # Verify Performance Chart + Monthly Performance side-by-side in top row
                page2.wait_for_selector("text=Cumulative Realized R", timeout=5000)
                assert page2.locator("text=Cumulative Realized R").is_visible()
                assert page2.locator("text=Monthly Performance").is_visible()
                assert page2.locator("text=Daily Results Calendar").is_visible()

                # Screenshot: Analytics 2-Column Top Row + Daily Calendar
                page2.screenshot(path=str(ARTIFACT_SCREENSHOTS_DIR / "05_analytics_2_column_top_row_1920x1080.png"))

                context_desktop.close()
                browser.close()

            print("[E2E] SUCCESS: All Playwright E2E verification scenarios passed!")

        finally:
            proc.terminate()
            proc.wait()

    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)

if __name__ == "__main__":
    test_ux_hotfix_batch_02_e2e()
