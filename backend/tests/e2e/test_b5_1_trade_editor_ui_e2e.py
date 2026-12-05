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

def test_b5_1_trade_editor_quiet_ui_capture():
    temp_dir = Path(tempfile.mkdtemp(prefix="trading_b5_1_qa_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    try:
        test_db = temp_dir / "b5_1_qa.db"
        test_data = temp_dir / "data"
        test_attachments = test_data / "attachments"
        test_backups = test_data / "backups"
        test_attachments.mkdir(parents=True, exist_ok=True)
        test_backups.mkdir(parents=True, exist_ok=True)

        sample_img = temp_dir / "chart_breakout.png"
        create_sample_png(sample_img)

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

        port = 8897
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

        # 2. Seed Accounts & Catalogs
        client = httpx.Client(base_url=base_url, timeout=30.0)
        client.post("/api/v1/accounts", json={
            "name": "FTMO Challenge 100k",
            "provider": "FTMO",
            "account_type": "Prop Challenge",
            "currency": "USD",
            "default_risk_pct": 0.5
        })
        client.post("/api/v1/accounts", json={
            "name": "Apex 50k Funded",
            "provider": "Apex",
            "account_type": "Personal Live",
            "currency": "USD",
            "default_risk_pct": 1.0
        })

        # Seed Catalogs
        client.post("/api/v1/catalogs/strategies", json={"name": "ICT Silver Bullet"})
        client.post("/api/v1/catalogs/strategies", json={"name": "Liquidity Raid & MSS"})
        client.post("/api/v1/catalogs/setup-factors", json={"name": "Asian High Raid", "category": "Confluence"})
        client.post("/api/v1/catalogs/setup-factors", json={"name": "15m FVG Displacement", "category": "Confluence"})
        client.post("/api/v1/catalogs/setup-factors", json={"name": "SMT Divergence", "category": "Confluence"})

        # 3. Playwright browser session
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1440, "height": 950})
            page.goto(base_url)

            # Navigate to Trade Editor
            page.wait_for_selector("[data-testid='editor-tab-btn']")
            page.locator("[data-testid='editor-tab-btn']").click()
            page.wait_for_selector("input[placeholder*='EURUSD']")
            page.wait_for_timeout(600)

            # Screenshot 1: Clean Editor Initial State (Quiet Professional UI)
            page.screenshot(path=str(artifacts_dir / "01_b5_1_editor_empty_state.png"))

            # Test Confluence warning
            asset_input = page.locator("input[placeholder*='EURUSD']")
            asset_input.fill("SWEEP, FVG")
            page.wait_for_timeout(400)
            # Screenshot 2: Confluence Warning Banner
            page.screenshot(path=str(artifacts_dir / "02_b5_1_editor_confluence_warning.png"))

            # Fill real ticker
            asset_input.fill("EURUSD")
            page.wait_for_timeout(300)

            # Expand More Details
            page.locator("[data-testid='toggle-more-details-btn']").click()
            page.wait_for_timeout(300)
            page.locator("[data-testid='strategy-version-input']").fill("v2.0 London Open")
            page.locator("[data-testid='idea-title-input']").fill("EURUSD London High Raid into 15m MSS")
            
            # Select first factor chip
            chips = page.locator("button:has-text('Asian High Raid')")
            if chips.count() > 0:
                chips.first.click()
            page.wait_for_timeout(300)

            # Screenshot 3: Expanded More Details
            page.screenshot(path=str(artifacts_dir / "03_b5_1_editor_expanded_more_details.png"))

            # Configure first execution
            page.locator("input[placeholder='e.g. 2.5']").first.fill("3.0") # Plan RR
            page.wait_for_timeout(200)

            # Take Profit exit reason
            page.locator("[data-testid='exit-reason-take-profit']").first.click()
            page.wait_for_timeout(300)

            # Click confirm suggestion
            page.locator("button:has-text('Підтвердити')").first.click()
            page.wait_for_timeout(300)

            # Add execution 2
            page.locator("[data-testid='add-execution-btn']").click()
            page.wait_for_timeout(400)

            # Second execution: Short, -1.0R, Stop Loss
            page.locator("[data-testid='realized-r-input']").nth(1).fill("-1.0")
            page.locator("[data-testid='exit-reason-stop-loss']").nth(1).click()
            page.wait_for_timeout(300)

            # Screenshot 4: Multi-Execution Configured
            page.screenshot(path=str(artifacts_dir / "04_b5_1_editor_multi_executions_configured.png"))

            # Expand discipline & management details in execution 1
            page.locator("button:has-text('Дисципліна, теги, менеджмент...')").first.click()
            page.wait_for_timeout(300)

            # Screenshot 5: Discipline & Management Expanded
            page.screenshot(path=str(artifacts_dir / "05_b5_1_editor_discipline_management_expanded.png"))

            # Switch to Review Tab
            page.locator("[data-testid='review-tab-btn']").click()
            page.wait_for_timeout(300)
            page.locator("[data-testid='add-block-btn']").click()
            page.wait_for_timeout(300)
            page.locator("[data-testid='block-textarea']").first.fill("Підсумковий розбір: Ідея відпрацювала за планом на першому рахунку (+1.5% / 3R), другий рахунок був закритий по системному стопу.")
            page.wait_for_timeout(300)

            # Screenshot 6: Review Section
            page.screenshot(path=str(artifacts_dir / "06_b5_1_editor_review_section.png"))

            # Save Trade Idea
            page.locator("[data-testid='save-trade-btn']").click()
            page.wait_for_timeout(1500)

            browser.close()
    finally:
        try:
            proc.terminate()
            proc.wait(timeout=5)
        except Exception:
            pass
        shutil.rmtree(temp_dir, ignore_errors=True)

if __name__ == "__main__":
    test_b5_1_trade_editor_quiet_ui_capture()
    print("ALL B5.1 SCREENSHOTS CAPTURED SUCCESSFULLY!")
