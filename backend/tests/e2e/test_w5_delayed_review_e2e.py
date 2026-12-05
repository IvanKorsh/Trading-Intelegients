import os
import sys
import time
import shutil
import subprocess
import tempfile
from pathlib import Path
from datetime import datetime, timedelta, timezone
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

def test_w5_delayed_review_e2e():
    """
    Playwright E2E verification of W5: Delayed Review Module:
    1. Navigation to Review Tab with 168h Queue Metrics.
    2. Random candidate session with Blind Review masking.
    3. Reveal outcome toggle.
    4. Filling and submitting retrospective evaluation.
    5. Review history view with completed retrospective details.
    6. Non-mutation of historical trade financial metrics.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="w5_e2e_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "w5_test.db"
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

        port = 8892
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

            # Seed Strategy
            strat_res = httpx.post(f"{base_url}/api/v1/catalogs/strategies", json={
                "name": "EURUSD Liquidity Sweep",
                "description": "High probability reversal after Asian range liquidity grab",
                "target_markets": "Forex",
                "target_sessions": "London",
                "timeframes": "15m, 5m",
                "is_active": True
            })
            assert strat_res.status_code == 201
            strat_id = strat_res.json()["id"]

            # Seed Account
            acc_res = httpx.post(f"{base_url}/api/v1/accounts", json={
                "name": "Topstep 50k",
                "provider": "Topstep",
                "account_type": "Prop Challenge",
                "currency": "USD",
                "default_risk_pct": 1.0
            })
            assert acc_res.status_code == 201
            acc_id = acc_res.json()["id"]

            # Seed Trade 1: Eligible (Exit 10 days ago, 240h > 168h)
            ten_days_ago = (datetime.now(timezone.utc) - timedelta(days=10)).date().isoformat()
            trade1_res = httpx.post(f"{base_url}/api/v1/journal/ideas", json={
                "client_id": "w5-trade-eligible",
                "instrument": "EURUSD",
                "strategy_id": strat_id,
                "title": "Textbook Asian High Sweep",
                "executions": [
                    {
                        "account_id": acc_id,
                        "direction": "Long",
                        "entry_date": ten_days_ago,
                        "entry_time": "09:15:00",
                        "exit_date": ten_days_ago,
                        "exit_time": "12:30:00",
                        "timezone": "Europe/Kyiv",
                        "actual_risk_pct": 1.0,
                        "realized_r": 3.2,
                        "result": "Win"
                    }
                ],
                "blocks": [
                    {
                        "section": "analysis",
                        "timeframe": "15M",
                        "order_index": 0,
                        "content": "Asian session high swept at London open. Bullish MSS formed on 5M."
                    }
                ]
            })
            assert trade1_res.status_code == 201
            idea1_id = trade1_res.json()["id"]
            ex1_id = trade1_res.json()["executions"][0]["id"]

            # Seed Trade 2: Upcoming (Exit 2 days ago, 48h < 168h)
            two_days_ago = (datetime.now(timezone.utc) - timedelta(days=2)).date().isoformat()
            trade2_res = httpx.post(f"{base_url}/api/v1/journal/ideas", json={
                "client_id": "w5-trade-upcoming",
                "instrument": "GBPUSD",
                "strategy_id": strat_id,
                "title": "Recent London Move",
                "executions": [
                    {
                        "account_id": acc_id,
                        "direction": "Short",
                        "entry_date": two_days_ago,
                        "entry_time": "10:00:00",
                        "exit_date": two_days_ago,
                        "exit_time": "11:45:00",
                        "timezone": "Europe/Kyiv",
                        "actual_risk_pct": 1.0,
                        "realized_r": -1.0,
                        "result": "Lose"
                    }
                ]
            })
            assert trade2_res.status_code == 201

            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page(viewport={"width": 1400, "height": 900})

                # Step 1: Open Application and Navigate to Review Tab
                page.goto(base_url)
                page.wait_for_load_state("networkidle")

                page.click('[data-testid="review-tab-btn"]')
                page.wait_for_selector('[data-testid="metric-available-count"]')

                # Verify metrics
                assert page.inner_text('[data-testid="metric-available-count"]') == "1"
                assert page.inner_text('[data-testid="metric-upcoming-count"]') == "1"
                assert page.inner_text('[data-testid="metric-completed-count"]') == "0"

                # Capture Review Queue Initial State
                page.screenshot(path=str(artifacts_dir / "w5_review_queue_metrics.png"))

                # Step 2: Start Random Review Session
                page.click('[data-testid="start-review-btn"]')
                page.wait_for_selector('[data-testid="blind-mode-toggle"]')

                # Verify trade candidate context
                page.wait_for_selector('text=EURUSD')
                assert "EURUSD" in page.content()

                # Verify Blind Review Mode is active and outcome masked
                page.wait_for_selector('[data-testid="reveal-outcome-btn"]')
                assert page.is_visible('[data-testid="reveal-outcome-btn"]')
                page.screenshot(path=str(artifacts_dir / "w5_review_blind_mode_masked.png"))

                # Step 3: Reveal Outcome
                page.click('[data-testid="reveal-outcome-btn"]')
                page.wait_for_selector('[data-testid="revealed-result-badge"]')
                assert page.inner_text('[data-testid="revealed-result-badge"]') == "Win"
                assert "+3.2R" in page.inner_text('[data-testid="revealed-realized-r"]')

                # Step 4: Fill Retrospective Ratings
                # Set ratings: entry=5, discipline=5, management=4, psychology=4, exit=5
                page.click('[data-testid="rating-entry"] button:nth-child(5)')
                page.click('[data-testid="rating-discipline"] button:nth-child(5)')
                page.click('[data-testid="rating-management"] button:nth-child(4)')
                page.click('[data-testid="rating-psychology"] button:nth-child(4)')
                page.click('[data-testid="rating-exit"] button:nth-child(5)')

                # Fill Qualitative Takeaways
                page.fill(
                    '[data-testid="review-key-takeaway"]',
                    "168h retrospective confirms Asian high sweep setup was completely aligned with strategy rules."
                )
                page.fill(
                    '[data-testid="review-action-items"]',
                    "Keep waiting for clean liquidity sweeps during London Open."
                )

                page.screenshot(path=str(artifacts_dir / "w5_review_form_filled.png"))

                # Step 5: Save Review
                page.click('[data-testid="save-review-btn"]')
                page.wait_for_selector('text=успішно збережено', timeout=6000)

                # Step 6: Verify Metrics and History Tab
                time.sleep(2.0)
                page.click('[data-testid="subtab-history-btn"]')
                page.wait_for_selector('[data-testid="delayed-review-history-table"]')

                table_content = page.inner_text('[data-testid="delayed-review-history-table"]')
                assert "EURUSD" in table_content
                assert "Win" in table_content
                assert "+3.2R" in table_content
                assert "168h retrospective confirms" in table_content

                page.screenshot(path=str(artifacts_dir / "w5_review_history_table.png"))

                browser.close()

            # Step 7: Verify Historical Data Immutability via Backend API
            idea_verify = httpx.get(f"{base_url}/api/v1/journal/ideas/{idea1_id}")
            assert idea_verify.status_code == 200
            ex_data = idea_verify.json()["executions"][0]
            assert ex_data["id"] == ex1_id
            assert ex_data["realized_r"] == 3.2
            assert ex_data["actual_risk_pct"] == 1.0
            assert ex_data["result"] == "Win"

        finally:
            proc.terminate()
            proc.wait(timeout=5)

    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)
