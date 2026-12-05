import os
import sys
import time
import shutil
import subprocess
import tempfile
from pathlib import Path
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

def test_w7_historical_import_e2e():
    """
    Playwright E2E verification of W7: AI-assisted Historical Import MVP:
    1. Navigation to Historical Import workspace.
    2. File upload & structural inspection.
    3. AI / Heuristic Schema Mapping with confidence indicators.
    4. Deterministic Dry Run Validation with Zero R vs Lose anomaly preservation.
    5. Atomic Commit with automated pre-import backup.
    6. Journal verification of imported trades.
    7. Safe Rollback verification with protected state.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="w7_e2e_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "w7_test.db"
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
        env["AI_PROVIDER"] = "mock"

        # 1. Run migrations on isolated test DB
        mig_res = subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            env=env,
            capture_output=True,
            text=True
        )
        assert mig_res.returncode == 0, f"Alembic migration failed: {mig_res.stderr}"

        # 2. Create sample CSV file for import testing
        sample_csv_path = temp_dir / "historical_trades_test.csv"
        csv_content = (
            "Trade Date,Asset Pair,Order Direction,Entry Px,Exit Px,Net Profit,R-Multiple,Trade Outcome,Trading System,Comments\n"
            "2026-09-10 10:00:00,EURUSD,Buy,1.0820,1.0860,200.0,2.0,Win,ICT Silver Bullet,Clean morning setup\n"
            "2026-09-11 14:30:00,GBPUSD,Sell,1.2650,1.2680,-100.0,0.0,Lose,FVG Reversal,Zero R anomaly preserved faithfully\n"
            "2026-09-12 11:15:00,XAUUSD,Buy,2650.0,2665.0,350.0,1.8,Win,ICT Silver Bullet,Gold momentum continuation\n"
        )
        with open(sample_csv_path, "w", encoding="utf-8") as f:
            f.write(csv_content)

        port = 8894
        base_url = f"http://127.0.0.1:{port}"

        proc = subprocess.Popen(
            [
                sys.executable, "-m", "uvicorn", "backend.main:app",
                "--host", "127.0.0.1", "--port", str(port),
                "--log-level", "warning"
            ],
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL
        )

        try:
            wait_for_server(f"{base_url}/api/v1/accounts")

            # Seed default Strategy and Account
            strat_res = httpx.post(f"{base_url}/api/v1/catalogs/strategies", json={
                "name": "ICT Silver Bullet",
                "description": "ICT morning setup",
                "is_active": True
            })
            assert strat_res.status_code == 201

            acc_res = httpx.post(f"{base_url}/api/v1/accounts", json={
                "name": "Primary FTMO",
                "provider": "FTMO",
                "account_type": "Prop Funded",
                "currency": "USD",
                "default_risk_pct": 1.0
            })
            assert acc_res.status_code == 201

            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page(viewport={"width": 1400, "height": 900})

                # Step 1: Open app and navigate to Import Tab
                page.goto(base_url)
                page.wait_for_load_state("networkidle")

                page.click('[data-testid="import-tab-btn"]')
                page.wait_for_selector('[data-testid="tab-step-upload"]')

                # Capture Step 1 initial screen
                page.screenshot(path=str(artifacts_dir / "w7_import_upload_screen.png"))

                # Upload file
                page.set_input_files('[data-testid="import-file-input"]', str(sample_csv_path))
                page.wait_for_timeout(300)

                # Click inspect & map columns
                page.click('[data-testid="inspect-mapping-btn"]')

                # Step 2: Schema Mapping Screen
                page.wait_for_selector('[data-testid="tab-step-mapping"]')
                page.wait_for_selector('text=Target Fields & Column Association')
                page.screenshot(path=str(artifacts_dir / "w7_import_schema_mapping.png"))

                # Step 3: Run Dry-Run Validation
                page.click('[data-testid="run-dry-run-btn"]')
                page.wait_for_selector('[data-testid="commit-import-btn"]')
                page.wait_for_selector('text=Trade Validation Preview')

                # Verify Zero R Anomaly notice
                assert "Zero R Anomalies Preserved" in page.content() or "Anomaly preserved" in page.content()
                page.screenshot(path=str(artifacts_dir / "w7_import_dry_run_preview.png"))

                # Step 4: Commit Import
                page.click('[data-testid="commit-import-btn"]')
                page.wait_for_selector('[data-testid="batch-history-table"]', timeout=10000)

                # Capture Batch History Table with pre-backup
                page.screenshot(path=str(artifacts_dir / "w7_import_batch_history.png"))
                assert "COMPLETED" in page.content().upper()
                assert "historical_trades_test.csv" in page.content()

                # Step 5: Verify Trades appear in Journal
                page.click('[data-testid="journal-tab-btn"]')
                page.wait_for_load_state("networkidle")
                page.wait_for_selector('text=EURUSD', timeout=5000)
                assert "GBPUSD" in page.content()
                assert "XAUUSD" in page.content()
                page.screenshot(path=str(artifacts_dir / "w7_imported_trades_in_journal.png"))

                # Step 6: Safe Rollback
                page.click('[data-testid="import-tab-btn"]')
                page.wait_for_selector('[data-testid="tab-step-history"]')
                page.click('[data-testid="tab-step-history"]')

                page.wait_for_selector('[data-testid="batch-rollback-btn"]')
                page.click('[data-testid="batch-rollback-btn"]')

                # Rollback Confirmation Modal
                page.wait_for_selector('[data-testid="confirm-rollback-btn"]')
                page.click('[data-testid="confirm-rollback-btn"]')

                page.wait_for_selector('text=ROLLED_BACK', timeout=10000)
                page.screenshot(path=str(artifacts_dir / "w7_import_rollback_success.png"))

                # Step 7: Confirm Journal is now empty of rolled-back trades
                page.click('[data-testid="journal-tab-btn"]')
                page.wait_for_load_state("networkidle")
                time.sleep(0.5)

                # Verify execution rows are removed from DOM
                exec_rows = page.query_selector_all('[data-testid^="execution-row-"]')
                assert len(exec_rows) == 0

                # Verify journal ideas API returns 0 items
                journal_verify = httpx.get(f"{base_url}/api/v1/journal")
                assert journal_verify.status_code == 200
                assert len(journal_verify.json()["items"]) == 0

                browser.close()

        finally:
            proc.terminate()
            proc.wait(timeout=5)

    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)
