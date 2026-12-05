import os
import sys
import time
import shutil
import tempfile
import subprocess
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

def test_w3_lifecycle_polish_e2e():
    """
    Playwright E2E verification of W3: Idea Lifecycle Polish:
    1. Planned Idea (0 executions) -> shows 'Planned' badge.
    2. In Progress Idea (1 Open, 1 Win) -> shows 'In Progress' badge, NEVER 'Mixed'.
    3. Closed Idea (1 Win +3R, 1 Lose -1R) -> shows 'Closed' badge with individual result chips, NEVER 'Mixed'.
    4. Missed Idea -> shows 'Missed' badge.
    5. Trade Detail Modal renders canonical lifecycle badges consistently with Journal.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="w3_e2e_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "w3_test.db"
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
                "--host", "127.0.0.1", "--port", str(port),
                "--log-level", "warning"
            ],
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL
        )

        try:
            wait_for_server(f"{base_url}/api/v1/accounts")

            # Seed data via API
            with httpx.Client(base_url=base_url) as client:
                # 1. Accounts
                r_acc1 = client.post("/api/v1/accounts", json={
                    "name": "Alpha Prop Account",
                    "provider": "FTMO",
                    "account_type": "Prop Challenge",
                    "currency": "USD",
                    "default_risk_pct": 1.0,
                })
                assert r_acc1.status_code == 201
                acc1_id = r_acc1.json()["id"]

                r_acc2 = client.post("/api/v1/accounts", json={
                    "name": "Beta Personal Account",
                    "provider": "Bybit",
                    "account_type": "Personal Live",
                    "currency": "USD",
                    "default_risk_pct": 0.5,
                })
                assert r_acc2.status_code == 201
                acc2_id = r_acc2.json()["id"]

                # 2. Idea A: Planned (0 executions)
                r_ia = client.post("/api/v1/journal/ideas", json={
                    "client_id": "idea-planned-setup",
                    "instrument": "EURUSD",
                    "title": "Planned London Breakout",
                    "status": "open",
                    "executions": []
                })
                assert r_ia.status_code == 201
                ia_id = r_ia.json()["id"]

                # 3. Idea B: In Progress Multi-Execution (1 Win + 1 Open)
                r_ib = client.post("/api/v1/journal/ideas", json={
                    "client_id": "idea-in-progress-multi",
                    "instrument": "GBPUSD",
                    "title": "Multi-Account Runner",
                    "status": "open",
                    "executions": [
                        {
                            "account_id": acc1_id,
                            "direction": "Long",
                            "entry_date": "2026-10-18",
                            "entry_time": "08:30:00",
                            "exit_date": "2026-10-18",
                            "exit_time": "11:00:00",
                            "actual_risk_pct": 1.0,
                            "realized_r": 2.0,
                            "result": "Win",
                            "exit_reason": "Take Profit"
                        },
                        {
                            "account_id": acc2_id,
                            "direction": "Long",
                            "entry_date": "2026-10-18",
                            "entry_time": "08:30:00",
                            "actual_risk_pct": 0.5,
                            "result": "Open"
                        }
                    ]
                })
                assert r_ib.status_code == 201
                ib_id = r_ib.json()["id"]

                # 4. Idea C: Closed Multi-Execution (1 Win +3R, 1 Lose -1R)
                r_ic = client.post("/api/v1/journal/ideas", json={
                    "client_id": "idea-differing-closed",
                    "instrument": "BTCUSDT",
                    "title": "Differing Executions Trade",
                    "status": "closed",
                    "executions": [
                        {
                            "account_id": acc1_id,
                            "direction": "Short",
                            "entry_date": "2026-10-17",
                            "entry_time": "14:00:00",
                            "exit_date": "2026-10-17",
                            "exit_time": "16:00:00",
                            "actual_risk_pct": 1.0,
                            "realized_r": 3.0,
                            "result": "Win",
                            "exit_reason": "Take Profit"
                        },
                        {
                            "account_id": acc2_id,
                            "direction": "Short",
                            "entry_date": "2026-10-17",
                            "entry_time": "14:00:00",
                            "exit_date": "2026-10-17",
                            "exit_time": "14:45:00",
                            "actual_risk_pct": 0.5,
                            "realized_r": -1.0,
                            "result": "Lose",
                            "exit_reason": "Stop Loss"
                        }
                    ]
                })
                assert r_ic.status_code == 201
                ic_id = r_ic.json()["id"]

                # 5. Idea D: Missed Idea
                r_id = client.post("/api/v1/journal/ideas", json={
                    "client_id": "idea-missed-spike",
                    "instrument": "USDJPY",
                    "title": "Missed News Spike",
                    "status": "missed",
                    "executions": []
                })
                assert r_id.status_code == 201
                id_id = r_id.json()["id"]

            # Run Playwright Browser Automation
            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page(viewport={"width": 1440, "height": 950})

                page.goto(base_url)

                # Open Journal tab
                journal_btn = page.locator("[data-testid='journal-tab-btn']")
                journal_btn.wait_for(state="visible", timeout=10000)
                journal_btn.click()
                page.wait_for_timeout(600)

                # ==========================================================
                # Verification 1: Journal View Lifecycle Badges
                # ==========================================================
                # Check Planned trade (Idea A)
                row_a = page.locator(f"[data-testid='journal-idea-row-{ia_id}']")
                row_a.wait_for(state="visible", timeout=5000)
                text_a = row_a.text_content()
                assert "Planned" in text_a, f"Expected 'Planned' badge in row A, got: {text_a}"
                assert "Mixed" not in text_a

                # Check In Progress trade with 1 Win + 1 Open (Idea B)
                row_b = page.locator(f"[data-testid='journal-idea-row-{ib_id}']")
                row_b.wait_for(state="visible", timeout=5000)
                text_b = row_b.text_content()
                assert "In Progress" in text_b, f"Expected 'In Progress' badge in row B, got: {text_b}"
                assert "Mixed" not in text_b, f"Row B must NEVER display 'Mixed', got: {text_b}"
                assert "+2R Win" in text_b or "+2.0R Win" in text_b, f"Row B should show partial win chip, got: {text_b}"

                # Check Closed trade with differing results (Idea C)
                row_c = page.locator(f"[data-testid='journal-idea-row-{ic_id}']")
                row_c.wait_for(state="visible", timeout=5000)
                text_c = row_c.text_content()
                assert "Closed" in text_c, f"Expected 'Closed' badge in row C, got: {text_c}"
                assert "Mixed" not in text_c, f"Row C must NEVER display 'Mixed', got: {text_c}"
                assert "+3R Win" in text_c or "+3.0R Win" in text_c
                assert "-1R Lose" in text_c or "-1.0R Lose" in text_c

                # Check Missed trade (Idea D)
                row_d = page.locator(f"[data-testid='journal-idea-row-{id_id}']")
                row_d.wait_for(state="visible", timeout=5000)
                text_d = row_d.text_content()
                assert "Missed" in text_d, f"Expected 'Missed' badge in row D, got: {text_d}"

                # Capture full Journal view screenshot
                page.screenshot(path=str(artifacts_dir / "w3_journal_lifecycle_statuses.png"))

                # ==========================================================
                # Verification 2: Trade Detail Modal Consistency
                # ==========================================================
                # Open Modal for In Progress Trade (Idea B)
                row_b.locator("td").nth(2).click()
                modal = page.locator("[data-testid='trade-detail-modal']")
                modal.wait_for(state="visible", timeout=5000)
                page.wait_for_timeout(300)
                modal_text_b = modal.text_content()
                assert "In Progress" in modal_text_b, f"Modal B should have 'In Progress' badge, got: {modal_text_b}"
                assert "Mixed" not in modal_text_b
                page.screenshot(path=str(artifacts_dir / "w3_trade_detail_in_progress.png"))

                # Close modal
                page.locator("[data-testid='close-detail-modal-btn']").click()
                modal.wait_for(state="hidden", timeout=5000)

                # Open Modal for Differing Closed Trade (Idea C)
                row_c.locator("td").nth(2).click()
                modal.wait_for(state="visible", timeout=5000)
                page.wait_for_timeout(300)
                modal_text_c = modal.text_content()
                assert "Closed" in modal_text_c, f"Modal C should have 'Closed' badge, got: {modal_text_c}"
                assert "Mixed" not in modal_text_c
                page.screenshot(path=str(artifacts_dir / "w3_trade_detail_differing_executions.png"))

                # Close modal
                page.locator("[data-testid='close-detail-modal-btn']").click()
                modal.wait_for(state="hidden", timeout=5000)

                # Open Modal for Planned Trade (Idea A)
                row_a.locator("td").nth(2).click()
                modal.wait_for(state="visible", timeout=5000)
                page.wait_for_timeout(300)
                modal_text_a = modal.text_content()
                assert "Planned" in modal_text_a, f"Modal A should have 'Planned' badge, got: {modal_text_a}"
                page.screenshot(path=str(artifacts_dir / "w3_trade_detail_planned.png"))

                # Close modal
                page.locator("[data-testid='close-detail-modal-btn']").click()
                modal.wait_for(state="hidden", timeout=5000)

                browser.close()

        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5.0)
            except subprocess.TimeoutExpired:
                proc.kill()

    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)
