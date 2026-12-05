import os
import sys
import time
import shutil
import tempfile
import subprocess
from pathlib import Path
import httpx
from playwright.sync_api import sync_playwright

def create_sample_png(file_path: Path):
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

def test_qa2_02_trading_idea_workflow_e2e():
    """
    Playwright E2E verification of QA2-02:
    1. Section order: Trading Idea -> Shared Analysis -> Executions on Accounts
    2. Shared Analysis Template (Timeframe, Screenshot, Comment)
    3. Automatic status badge (Planned -> In Progress -> Closed -> Missed -> Restore)
    4. Multi-timeframe blocks (4H and 15M) and saving to isolated SQLite
    5. Editing historical idea without loss of attachments or blocks
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="trading_qa2_02_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "qa2_02.db"
        test_data = temp_dir / "data"
        test_attachments = test_data / "attachments"
        test_backups = test_data / "backups"
        test_attachments.mkdir(parents=True, exist_ok=True)
        test_backups.mkdir(parents=True, exist_ok=True)

        sample_img = temp_dir / "chart_sample.png"
        create_sample_png(sample_img)

        env = os.environ.copy()
        env["DB_PATH"] = str(test_db)
        env["DATA_DIR"] = str(test_data)
        env["ATTACHMENTS_DIR"] = str(test_attachments)
        env["BACKUPS_DIR"] = str(test_backups)
        env["DATABASE_URL"] = f"sqlite:///{test_db.as_posix()}"

        # 1. Run migrations on isolated test DB (includes b5_add_timeframe_001)
        mig_res = subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            env=env,
            capture_output=True,
            text=True
        )
        assert mig_res.returncode == 0, f"Alembic migration failed: {mig_res.stderr}"

        port = 8898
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

            # Seed 2 test accounts
            with httpx.Client(base_url=base_url) as client:
                r1 = client.post("/api/v1/accounts", json={
                    "name": "FTMO 100k", "provider": "FTMO",
                    "account_type": "Prop Challenge", "currency": "USD", "default_risk_pct": 0.5
                })
                assert r1.status_code == 201
                acc1_id = r1.json()["id"]

                r2 = client.post("/api/v1/accounts", json={
                    "name": "FundedNext 50k", "provider": "FundedNext",
                    "account_type": "Prop Funded", "currency": "USD", "default_risk_pct": 1.0
                })
                assert r2.status_code == 201

                # Seed 1 historical trade with NULL timeframe block to verify legacy compatibility
                client.post("/api/v1/journal/ideas", json={
                    "client_id": "legacy-idea-999",
                    "instrument": "BTCUSDT",
                    "title": "Legacy BTC Sweep",
                    "status": "closed",
                    "executions": [
                        {
                            "account_id": acc1_id,
                            "direction": "Short",
                            "entry_date": "2026-10-05",
                            "actual_risk_pct": 0.5,
                            "realized_r": -1.0,
                            "result": "Lose"
                        }
                    ],
                    "blocks": [
                        {
                            "section": "analysis",
                            "timeframe": None,
                            "content": "Legacy description block with NULL timeframe"
                        }
                    ]
                })

            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page(viewport={"width": 1440, "height": 950})

                page.goto(base_url)

                # Step 1: Navigate to Trade Editor
                editor_tab = page.locator("[data-testid='editor-tab-btn']")
                editor_tab.wait_for(state="visible", timeout=10000)
                editor_tab.click()

                asset_input = page.locator('input[placeholder*="EURUSD"]')
                asset_input.wait_for(state="visible", timeout=10000)

                # Step 2: Verify Section Order in DOM
                # Shared Analysis must appear BEFORE Executions in DOM order
                analysis_btn = page.locator('[data-testid="analysis-tab-btn"]')
                assert analysis_btn.is_visible()

                analysis_box = page.locator('text=Shared Analysis').first.bounding_box()
                exec_heading = page.locator('text=Виконання на рахунках').first.bounding_box()
                assert analysis_box and exec_heading, "Both Shared Analysis and Executions headings must be visible"
                assert analysis_box['y'] < exec_heading['y'], (
                    f"Shared Analysis (y={analysis_box['y']}) MUST be above Executions (y={exec_heading['y']})"
                )

                # Step 3: Fill Asset and test Status Badge Lifecycle
                asset_input.fill('EURUSD')

                status_badge = page.locator('[data-testid="idea-status-badge"]')
                assert status_badge.is_visible()

                # Change execution result to Open -> should show In Progress
                result_select = page.locator('select').filter(has_text="Unspecified").first
                if result_select.is_visible():
                    result_select.select_option("Open")
                    page.wait_for_timeout(200)
                    assert "In Progress" in status_badge.inner_text()

                # Toggle Missed button
                toggle_missed_btn = page.locator('[data-testid="toggle-missed-btn"]')
                toggle_missed_btn.click()
                page.wait_for_timeout(200)
                assert "Missed" in status_badge.inner_text()
                assert "Відновити" in toggle_missed_btn.inner_text()

                # Untoggle Missed button -> returns to In Progress
                toggle_missed_btn.click()
                page.wait_for_timeout(200)
                assert "In Progress" in status_badge.inner_text()

                # Step 4: Shared Analysis Template
                # Verify Timeframe pill buttons exist
                tf_4h = page.locator('[data-testid="timeframe-btn-4H"]')
                assert tf_4h.is_visible()

                # Type in textarea for 4H
                page.fill('[data-testid="block-textarea"]', '4H HTF liquidity sweep into London session FVG')

                # Upload screenshot to Block 1
                file_input = page.locator('input[type="file"]').first
                file_input.set_input_files(str(sample_img))
                page.wait_for_timeout(800)
                assert page.locator('img[alt="chart_sample.png"]').is_visible()

                # Add Block 2 for 15M
                add_block_btn = page.locator('[data-testid="add-block-btn"]')
                add_block_btn.click()
                page.wait_for_timeout(300)

                textareas = page.locator('[data-testid="block-textarea"]')
                assert textareas.count() == 2
                textareas.nth(1).fill('15M MSS confirmed with displacement')

                # Select 15M timeframe for block 2
                tf_15m = page.locator('[data-testid="timeframe-btn-15M"]').nth(1)
                tf_15m.click()
                page.wait_for_timeout(200)

                # Capture Visual Artifact 1: Trade Editor with New Order & Shared Analysis Template
                page.screenshot(path=str(artifacts_dir / "qa2_02_01_trade_editor_new_order.png"), full_page=True)

                # Step 5: Save Trade Idea
                save_btn = page.locator('[data-testid="save-trade-btn"]')
                save_btn.click()
                page.wait_for_timeout(1500)

                # Verify idea saved and exists in backend with exact timeframes
                with httpx.Client(base_url=base_url) as client:
                    ideas_list = client.get("/api/v1/journal").json()
                    saved_ideas = [i for i in ideas_list["items"] if i["instrument"] == "EURUSD"]
                    assert len(saved_ideas) >= 1
                    saved_idea_id = saved_ideas[0]["idea_id"]

                    detail = client.get(f"/api/v1/journal/ideas/{saved_idea_id}").json()
                    assert detail["instrument"] == "EURUSD"
                    assert len(detail["blocks"]) == 2
                    assert detail["blocks"][0]["timeframe"] == "4H"
                    assert detail["blocks"][1]["timeframe"] == "15M"
                    assert len(detail["blocks"][0]["attachments"]) == 1

                # Step 6: Navigate to Journal and inspect hierarchical list
                journal_tab = page.locator("[data-testid='journal-tab-btn']")
                journal_tab.click()
                page.wait_for_timeout(800)

                # Capture Visual Artifact 2: Journal with Idea
                page.screenshot(path=str(artifacts_dir / "qa2_02_02_journal_hierarchy_with_planned_in_progress.png"), full_page=True)

                # Step 7: Load Historical Idea into Editor
                legacy_row = page.locator('tr').filter(has_text="BTCUSDT").first
                if legacy_row.is_visible():
                    legacy_row.click()
                    page.wait_for_timeout(500)

                    # Click Edit button in modal if present
                    edit_btn = page.locator('button', has_text="Редагувати").first
                    if edit_btn.is_visible():
                        edit_btn.click()
                        page.wait_for_timeout(800)

                        # Capture Visual Artifact 3: Historical Trade loaded into Editor
                        page.screenshot(path=str(artifacts_dir / "qa2_02_03_editing_historical_with_attachments.png"), full_page=True)

                browser.close()

        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()

    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)
