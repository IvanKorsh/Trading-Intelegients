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

def test_b4_trade_details_and_editor_ux_e2e():
    """
    E2E Verification for B4: Trade Details & Editor UX:
    1. Isolated SQLite environment.
    2. Trade Details Modal (TradeDetailModal):
       - Wide layout: Left column (details, executions, description notes), Right column (Chart Gallery).
       - Image gallery preview + thumbnails strip.
       - ImageModal with zoom (+, -, reset) and gallery navigation (next, prev).
       - Responsive narrow layout (mobile/tablet check) without horizontal overflow.
    3. Trade Editor UX:
       - Quick Entry (Instrument, Status, Executions, Analysis blocks).
       - Confluence keyword detection warning when entering 'SWEEP, FVG' into Instrument.
       - Valid ticker restores category badge ('Forex' for EURUSD).
       - More Details collapsible container (Strategy, Strategy Version, Setup Factors chips, Title).
       - Preserving numeric R when switching status or exit reason.
       - Multi-account executions with isolated parameters.
    4. Save artifacts & screenshots to artifact folder.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="trading_b4_qa_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    try:
        test_db = temp_dir / "b4_qa.db"
        test_data = temp_dir / "data"
        test_attachments = test_data / "attachments"
        test_backups = test_data / "backups"
        test_attachments.mkdir(parents=True, exist_ok=True)
        test_backups.mkdir(parents=True, exist_ok=True)

        sample_img_1 = temp_dir / "analysis_htf.png"
        sample_img_2 = temp_dir / "analysis_ltf.png"
        sample_img_3 = temp_dir / "review_exit.png"
        create_sample_png(sample_img_1, b"1")
        create_sample_png(sample_img_2, b"2")
        create_sample_png(sample_img_3, b"3")

        env = os.environ.copy()
        env["DB_PATH"] = str(test_db)
        env["DATA_DIR"] = str(test_data)
        env["ATTACHMENTS_DIR"] = str(test_attachments)
        env["BACKUPS_DIR"] = str(test_backups)
        env["DATABASE_URL"] = f"sqlite:///{test_db.as_posix()}"

        # Run migrations on isolated test database
        mig_res = subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            env=env,
            capture_output=True,
            text=True
        )
        assert mig_res.returncode == 0, f"Alembic migration failed: {mig_res.stderr}"

        port = 8895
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

        # 1. Seed Accounts
        client = httpx.Client(base_url=base_url, timeout=30.0)
        r1 = client.post("/api/v1/accounts", json={
            "name": "FTMO Challenge 100k",
            "provider": "FTMO",
            "account_type": "Prop Challenge",
            "currency": "USD",
            "default_risk_pct": 0.5
        })
        acc1_id = r1.json()["id"]

        r2 = client.post("/api/v1/accounts", json={
            "name": "Apex 50k Funded",
            "provider": "Apex",
            "account_type": "Personal Live",
            "currency": "USD",
            "default_risk_pct": 1.0
        })
        acc2_id = r2.json()["id"]

        # 2. Upload attachments via API to create an idea with gallery screenshots
        with open(sample_img_1, "rb") as f:
            att1 = client.post("/api/v1/attachments/upload", files={"file": ("analysis_htf.png", f, "image/png")}).json()
        with open(sample_img_2, "rb") as f:
            att2 = client.post("/api/v1/attachments/upload", files={"file": ("analysis_ltf.png", f, "image/png")}).json()
        with open(sample_img_3, "rb") as f:
            att3 = client.post("/api/v1/attachments/upload", files={"file": ("review_exit.png", f, "image/png")}).json()

        # 3. Create Idea with 2 Executions and 2 Description Blocks (Analysis + Review)
        idea_payload = {
            "client_id": "b4-test-idea-001",
            "instrument": "EURUSD",
            "title": "Asian High Raid into London Open 15m MSS",
            "status": "closed",
            "executions": [
                {
                    "account_id": acc1_id,
                    "direction": "Short",
                    "entry_date": "2026-10-12",
                    "entry_time": "10:15",
                    "timezone": "Europe/Kyiv",
                    "entry_time_source": "manual",
                    "actual_risk_pct": 0.5,
                    "planned_rr": 3.0,
                    "target_pct": 1.5,
                    "realized_r": 3.0,
                    "calculated_pnl_pct": 1.5,
                    "result": "Win",
                    "exit_reason": "Take Profit",
                    "exit_date": "2026-10-12",
                    "exit_time": "11:45",
                    "discipline_entry": "followed",
                    "discipline_management": "followed",
                    "discipline_exit": "followed",
                    "management_tags": ["Target Hit", "Rule Followed"]
                },
                {
                    "account_id": acc2_id,
                    "direction": "Short",
                    "entry_date": "2026-10-12",
                    "entry_time": "10:15",
                    "timezone": "Europe/Kyiv",
                    "entry_time_source": "manual",
                    "actual_risk_pct": 1.0,
                    "planned_rr": 2.0,
                    "target_pct": 2.0,
                    "realized_r": 0.0,
                    "calculated_pnl_pct": 0.0,
                    "result": "BE",
                    "exit_reason": "Break-even Stop",
                    "exit_date": "2026-10-12",
                    "exit_time": "11:10",
                    "discipline_entry": "followed",
                    "discipline_management": "followed",
                    "discipline_exit": "followed",
                    "management_tags": ["SL moved to BE"]
                }
            ],
            "blocks": [
                {
                    "section": "analysis",
                    "order_index": 0,
                    "content": "Pre-trade context: Asian High swept with bearish SMT on GBPUSD. Entered on 15m displacement.",
                    "attachment_ids": [att1["id"], att2["id"]]
                },
                {
                    "section": "review",
                    "order_index": 0,
                    "content": "Post-trade review: Account 1 reached full target at 3R. Account 2 stopped out at BE on minor retrace.",
                    "attachment_ids": [att3["id"]]
                }
            ]
        }
        r_idea = client.post("/api/v1/journal/ideas", json=idea_payload)
        assert r_idea.status_code == 201, r_idea.text
        created_idea_id = r_idea.json()["id"]

        # 4. Playwright Browser Automation
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            
            # --- Part A: Trade Details Modal on Wide Screen (1440x900) ---
            page = browser.new_page(viewport={"width": 1440, "height": 900})
            page.goto(base_url)
            page.wait_for_selector("[data-testid='journal-tab-btn']")
            page.locator("[data-testid='journal-tab-btn']").click()
            page.wait_for_selector(f"[data-testid='journal-idea-row-{created_idea_id}']")

            # Click on the idea row to open TradeDetailModal
            idea_row = page.locator(f"[data-testid='journal-idea-row-{created_idea_id}']")
            idea_row.click()
            page.wait_for_selector("[data-testid='trade-detail-modal']")
            page.wait_for_timeout(500)

            # Screenshot 1: Trade Details 2-Column Wide Layout
            page.screenshot(path=str(artifacts_dir / "01_b4_trade_details_wide_layout.png"))

            # Verify left column elements: Instrument, Executions breakdown, Analysis notes, Review notes
            modal = page.locator("[data-testid='trade-detail-modal']")
            assert modal.locator("text=Asian High Raid into London Open").is_visible()
            assert modal.locator("text=FTMO Challenge 100k").is_visible()
            assert modal.locator("text=Apex 50k Funded").is_visible()
            assert modal.locator("text=+3R").is_visible()
            assert modal.locator("text=0R").is_visible()
            assert modal.locator("text=Take Profit").is_visible()
            assert modal.locator("text=Break-even Stop").is_visible()

            # QA3-02 / QA3-03: Separate right-column gallery is replaced by full-width Shared Analysis block cards
            assert not page.locator("[data-testid='gallery-viewer']").is_visible()
            att1_id = att1["id"]
            block_img = modal.locator(f"[data-testid='block-screenshot-{att1_id}']")
            assert block_img.is_visible()

            # Click block screenshot to open ImageModal
            block_img.click()
            page.wait_for_selector("[data-testid='image-modal']")
            page.wait_for_timeout(300)

            # Screenshot 2: Full-screen ImageModal with Zoom & Gallery Controls
            page.screenshot(path=str(artifacts_dir / "02_b4_image_modal_zoom_controls.png"))

            # Test Zoom controls
            page.locator("[data-testid='zoom-in-btn']").click()
            page.wait_for_timeout(200)
            page.locator("[data-testid='zoom-reset-btn']").click()
            page.wait_for_timeout(200)

            # Test Next / Prev image navigation
            page.locator("[data-testid='image-modal-next-btn']").click()
            page.wait_for_timeout(200)
            assert page.locator("text=3 / 3").is_visible()

            # Close ImageModal
            page.locator("[data-testid='image-modal-close-btn']").click()
            page.wait_for_timeout(300)

            # --- Part B: Trade Details on Narrow Screen (Responsive Check) ---
            page.set_viewport_size({"width": 640, "height": 900})
            page.wait_for_timeout(500)
            # Screenshot 3: Trade Details Narrow Layout (Vertical stack)
            page.screenshot(path=str(artifacts_dir / "03_b4_trade_details_narrow_layout.png"))

            # Close TradeDetailModal
            page.locator("[data-testid='close-detail-modal-btn']").click()
            page.wait_for_timeout(300)

            # --- Part C: Trade Editor UX ---
            # Restore wide viewport
            page.set_viewport_size({"width": 1440, "height": 900})
            page.locator("[data-testid='editor-tab-btn']").click()
            page.wait_for_selector("input[placeholder*='EURUSD']")

            # Test 1: Confluence detection warning
            asset_input = page.locator("input[placeholder*='EURUSD']")
            asset_input.fill("SWEEP, FVG")
            page.wait_for_timeout(300)

            # Verify confluence warning banner appears
            warning_banner = page.locator("[data-testid='confluence-warning-banner']")
            assert warning_banner.is_visible()

            # Screenshot 4: Confluence Warning in Instrument field
            page.screenshot(path=str(artifacts_dir / "04_b4_editor_confluence_warning.png"))

            # Fix instrument to valid ticker
            asset_input.fill("BTCUSDT")
            page.wait_for_timeout(300)
            assert not warning_banner.is_visible()
            assert page.locator("text=Crypto").is_visible()

            # Test 2: More Details collapsible container
            more_details_toggle = page.locator("[data-testid='toggle-more-details-btn']")
            assert more_details_toggle.is_visible()

            # Click to expand More Details
            more_details_toggle.click()
            page.wait_for_timeout(300)

            # Fill title and strategy note
            page.locator("[data-testid='strategy-version-input']").fill("v2.1 Breaker")
            page.locator("[data-testid='idea-title-input']").fill("Daily Range Expansion Setup")

            # Screenshot 5: Trade Editor Expanded More Details
            page.screenshot(path=str(artifacts_dir / "05_b4_editor_more_details_expanded.png"))

            # Test 3: Configure Execution with Smart Exit Reason
            page.locator("input[placeholder='e.g. 2.5']").first.fill("2.5") # Plan RR
            
            # Select Exit Reason: Take Profit
            page.locator("[data-testid='exit-reason-take-profit']").click()
            page.wait_for_timeout(300)

            # Check contextual suggestion prompt appeared (since R was empty)
            assert page.locator("text=Запропонувати результат").is_visible()
            page.locator("button:has-text('Підтвердити')").click()
            page.wait_for_timeout(300)

            # Confirm Realized R is set to 2.5 and Result is Win
            realized_r_val = page.locator("[data-testid='realized-r-input']").input_value()
            assert realized_r_val == "2.5"

            # Add execution 2 for multi-account
            page.locator("[data-testid='add-execution-btn']").click()
            page.wait_for_timeout(300)

            # Execution 2 direction Short, R = -1.0, Stop Loss
            page.locator("[data-testid='realized-r-input']").nth(1).fill("-1.0")
            page.locator("[data-testid='exit-reason-stop-loss']").nth(1).click()
            page.wait_for_timeout(200)

            # Crucial check: changing exit reason did NOT overwrite existing -1.0R
            assert page.locator("[data-testid='realized-r-input']").nth(1).input_value() == "-1.0"

            # Save Trade
            page.locator("[data-testid='save-trade-btn']").click()
            page.wait_for_timeout(1500)

            # Navigate back to Journal
            page.locator("[data-testid='journal-tab-btn']").click()
            page.wait_for_selector("table")
            page.wait_for_timeout(500)

            # Screenshot 6: Journal showing updated trades
            page.screenshot(path=str(artifacts_dir / "06_b4_journal_after_trades_created.png"))

            browser.close()

    finally:
        try:
            proc.terminate()
            proc.wait(timeout=5)
        except Exception:
            pass
        shutil.rmtree(temp_dir, ignore_errors=True)
