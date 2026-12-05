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

def test_w6_ai_intelligence_e2e():
    """
    Playwright E2E verification of W6: AI Intelligence MVP:
    1. Navigation to AI Intelligence tab with live status bar.
    2. Trade Intelligence execution on selected idea with grounded scores and steps.
    3. Performance Intelligence with small-sample-size safety banner.
    4. AI Trading Mentor conversational chat with grounded stoic coaching.
    5. Complete non-mutation of underlying historical trading data.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="w6_e2e_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "w6_test.db"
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

        port = 8893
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
                "name": "ICT Silver Bullet NQ",
                "description": "Index futures 10:00 AM NY FVG setup",
                "target_markets": "Indices",
                "target_sessions": "New York AM",
                "timeframes": "5m, 1m",
                "is_active": True
            })
            assert strat_res.status_code == 201
            strat_id = strat_res.json()["id"]

            # Seed Account
            acc_res = httpx.post(f"{base_url}/api/v1/accounts", json={
                "name": "Topstep 100k",
                "provider": "Topstep",
                "account_type": "Prop Challenge",
                "currency": "USD",
                "default_risk_pct": 1.0
            })
            assert acc_res.status_code == 201
            acc_id = acc_res.json()["id"]

            # Seed Trade Idea
            trade_res = httpx.post(f"{base_url}/api/v1/journal/ideas", json={
                "client_id": "w6-ai-trade-1",
                "instrument": "NQ",
                "strategy_id": strat_id,
                "title": "Clean AM Liquidity Sweep",
                "executions": [
                    {
                        "account_id": acc_id,
                        "direction": "Long",
                        "entry_date": "2026-10-15",
                        "entry_time": "10:05:00",
                        "exit_date": "2026-10-15",
                        "exit_time": "10:45:00",
                        "timezone": "Europe/Kyiv",
                        "actual_risk_pct": 1.0,
                        "realized_r": 2.8,
                        "result": "Win",
                        "discipline_entry": "followed",
                        "discipline_management": "followed",
                        "discipline_exit": "followed",
                        "exit_reason": "Take Profit"
                    }
                ],
                "blocks": [
                    {
                        "section": "analysis",
                        "timeframe": "5M",
                        "content": "Clean liquidity sweep of Asian session high, followed by rapid MSS and FVG tap."
                    }
                ]
            })
            assert trade_res.status_code == 201
            idea_id = trade_res.json()["id"]
            ex_id = trade_res.json()["executions"][0]["id"]

            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page(viewport={"width": 1400, "height": 900})

                # Step 1: Open Application and Navigate to AI Intelligence Tab
                page.goto(base_url)
                page.wait_for_load_state("networkidle")

                page.click('[data-testid="ai-tab-btn"]')
                page.wait_for_selector('[data-testid="subtab-trade-btn"]')

                # Capture AI Overview / Status state
                page.screenshot(path=str(artifacts_dir / "w6_ai_status_and_trade_tab.png"))

                # Step 2: Trade Intelligence Execution
                page.wait_for_selector('[data-testid="run-trade-intelligence-btn"]')
                page.click('[data-testid="run-trade-intelligence-btn"]')

                page.wait_for_selector('[data-testid="trade-intelligence-result"]')
                assert page.is_visible('[data-testid="adherence-badge"]')
                assert "NQ" in page.content()

                page.screenshot(path=str(artifacts_dir / "w6_trade_intelligence_audit.png"))

                # Step 3: Performance Intelligence Tab
                page.click('[data-testid="subtab-performance-btn"]')
                page.wait_for_selector('[data-testid="performance-intelligence-result"]')

                # Verify small sample warning banner is visible
                assert page.is_visible('[data-testid="small-sample-warning-banner"]')
                assert "малий розмір вибірки" in page.inner_text('[data-testid="small-sample-warning-banner"]').lower()

                page.screenshot(path=str(artifacts_dir / "w6_performance_intelligence_audit.png"))

                # Step 4: AI Mentor Chat Tab
                page.click('[data-testid="subtab-mentor-btn"]')
                page.wait_for_selector('[data-testid="mentor-input"]')

                # Type question
                page.fill('[data-testid="mentor-input"]', "Як впоратися з бажанням відігратися після стоп-лосу?")
                page.click('[data-testid="mentor-send-btn"]')

                # Wait for assistant reply bubble
                page.wait_for_selector('[data-testid="mentor-message-bubble"]:nth-child(3)', timeout=8000)
                bubbles = page.query_selector_all('[data-testid="mentor-message-bubble"]')
                assert len(bubbles) >= 3

                page.screenshot(path=str(artifacts_dir / "w6_ai_mentor_chat.png"))

                browser.close()

            # Step 5: Verify Historical Data Immutability
            verify_res = httpx.get(f"{base_url}/api/v1/journal/ideas/{idea_id}")
            assert verify_res.status_code == 200
            ex_check = verify_res.json()["executions"][0]
            assert ex_check["id"] == ex_id
            assert ex_check["realized_r"] == 2.8
            assert ex_check["actual_risk_pct"] == 1.0
            assert ex_check["result"] == "Win"

        finally:
            proc.terminate()
            proc.wait(timeout=5)

    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)
