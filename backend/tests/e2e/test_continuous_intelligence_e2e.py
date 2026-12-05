import os
import sys
import time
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

def test_continuous_intelligence_e2e():
    """
    Playwright E2E test for W6.2 Continuous Trading Intelligence:
    1. Continuous Dashboard as default tab.
    2. Batch Analysis Queue, token cost estimate, and modal confirmation.
    3. Incremental batch execution and live result presentation.
    4. Quick Model Switcher in top status bar.
    5. AI Mentor Chat with persistent profile memory.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="cont_e2e_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "cont_test.db"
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
        env["APP_ENV"] = "test"
        env["AI_PROVIDER"] = "mock"
        env["CONTINUOUS_AI_FILE"] = str(test_data / "continuous_intelligence.json")

        # 1. Run migrations on isolated test DB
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
                sys.executable, "-m", "uvicorn", "backend.main:app",
                "--host", "127.0.0.1", "--port", str(port),
                "--log-level", "warning"
            ],
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL
        )

        try:
            wait_for_server(f"{base_url}/api/v1/ai/status")

            # Seed test data via HTTP client
            with httpx.Client() as client:
                # Seed Account
                acc_r = client.post(f"{base_url}/api/v1/accounts", json={
                    "name": "Prop Trading 100k",
                    "provider": "FTMO",
                    "account_type": "Prop Funded",
                    "initial_balance": 100000.0,
                    "currency": "USD",
                    "default_risk_pct": 1.0,
                    "is_active": True
                })
                acc_r.raise_for_status()
                acc_id = acc_r.json()["id"]

                # Seed Strategy
                strat_r = client.post(f"{base_url}/api/v1/catalogs/strategies", json={
                    "name": "London Sweep & Target",
                    "rules_notes": "Enter on 15M sweep of Asian high/low with target 2R.",
                    "target_sessions": "London",
                    "timeframes": "15M",
                    "is_active": True
                })
                strat_r.raise_for_status()
                strat_id = strat_r.json()["id"]

                # Seed 4 Trading Ideas with executions
                for i in range(1, 5):
                    ir = client.post(f"{base_url}/api/v1/journal/ideas", json={
                        "client_id": f"seed-cont-idea-{i}",
                        "instrument": "EURUSD" if i % 2 == 0 else "GBPUSD",
                        "status": "closed",
                        "strategy_id": strat_id,
                        "executions": [
                            {
                                "account_id": acc_id,
                                "direction": "Long" if i % 2 == 0 else "Short",
                                "entry_date": f"2026-10-1{i}",
                                "entry_time": "10:15:00",
                                "exit_date": f"2026-10-1{i}",
                                "exit_time": "12:00:00",
                                "actual_risk_pct": 1.0,
                                "planned_rr": 2.0,
                                "realized_r": 0.0 if i == 1 else (2.0 if i == 2 else -1.0),
                                "result": "BE" if i == 1 else ("Win" if i == 2 else "Lose"),
                                "discipline_entry": "followed",
                                "discipline_management": "deviated" if i == 1 else "followed",
                                "discipline_exit": "followed",
                                "exit_reason": "Break-even Stop" if i == 1 else ("Take Profit" if i == 2 else "Stop Loss")
                            }
                        ]
                    })
                    ir.raise_for_status()

            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page(viewport={"width": 1440, "height": 900})

                page.goto(base_url)
                page.wait_for_load_state("networkidle")

                # Navigate to AI tab
                page.click('[data-testid="ai-tab-btn"]')
                page.wait_for_selector('[data-testid="subtab-dashboard-btn"]')

                # Step 1: Verify Continuous Dashboard is default
                assert page.locator('[data-testid="subtab-dashboard-btn"]').is_visible()
                page.wait_for_selector('text=Угод у журналі')

                # Screenshot: Dashboard before batch analysis
                page.screenshot(path=str(artifacts_dir / "w6_2_continuous_dashboard_pending.png"))

                # Step 2: Navigate to Batch Analysis
                page.click('[data-testid="subtab-batch-btn"]')
                page.wait_for_selector('[data-testid="start-batch-analysis-btn"]')

                # Screenshot: Batch queue
                page.screenshot(path=str(artifacts_dir / "w6_2_batch_analysis_queue.png"))

                # Step 3: Click Start Batch and open modal
                page.click('[data-testid="start-batch-analysis-btn"]')
                page.wait_for_selector('[data-testid="confirm-batch-modal-btn"]')

                # Screenshot: Batch confirmation modal
                page.screenshot(path=str(artifacts_dir / "w6_2_batch_analysis_confirm_modal.png"))

                # Confirm batch
                page.click('[data-testid="confirm-batch-modal-btn"]')
                page.wait_for_selector('text=Пакетний аналіз успішно завершено!', timeout=10000)

                # Screenshot: Batch completed
                page.screenshot(path=str(artifacts_dir / "w6_2_batch_analysis_confirmed.png"))

                # Step 4: Switch back to Continuous Dashboard
                page.click('[data-testid="subtab-dashboard-btn"]')
                page.wait_for_selector('text=Пріоритети процесу на наступний торговий період')
                assert page.locator('text=Пріоритети процесу на наступний торговий період').is_visible()

                # Screenshot: Updated Continuous Dashboard
                page.screenshot(path=str(artifacts_dir / "w6_2_continuous_dashboard.png"))

                # Step 5: Test Quick Model Switcher in top bar
                quick_select = page.locator('[data-testid="quick-model-select"]')
                assert quick_select.is_visible()
                # Click refresh models icon
                page.click('[data-testid="refresh-quick-models-btn"]')
                page.wait_for_timeout(300)

                # Screenshot: Quick Model Switcher in top status bar
                page.screenshot(path=str(artifacts_dir / "w6_2_quick_model_switcher.png"))

                # Step 6: Test AI Mentor with Profile Memory
                page.click('[data-testid="subtab-mentor-btn"]')
                page.wait_for_selector('[data-testid="mentor-input"]')

                # Ask about recurring errors
                page.fill('[data-testid="mentor-input"]', 'Які помилки повторюються найчастіше?')
                page.click('[data-testid="mentor-send-btn"]')
                page.wait_for_selector('text=Згідно з вашим торговим профілем', timeout=10000)

                # Screenshot: Mentor Memory
                page.screenshot(path=str(artifacts_dir / "w6_2_mentor_memory_response.png"))

                browser.close()

        finally:
            proc.terminate()
            try:
                proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                proc.kill()

    finally:
        pass
