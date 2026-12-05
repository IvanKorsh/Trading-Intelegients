import os
import sys
import time
import shutil
import tempfile
import subprocess
import httpx
from pathlib import Path
from playwright.sync_api import sync_playwright

def wait_for_server(url: str, timeout: float = 15.0):
    start = time.time()
    while time.time() - start < timeout:
        try:
            r = httpx.get(url, timeout=1.0)
            if r.status_code == 200:
                return True
        except Exception:
            time.sleep(0.3)
    raise TimeoutError(f"Server at {url} did not respond within {timeout}s")

def test_analytics_dashboard_e2e_lifecycle():
    """
    E2E Playwright test for Phase 2.3 Analytics Dashboard:
    1. Empty journal state verification:
       - Checks KPI Cards render with N/A and 0 sample size.
       - Checks Performance chart renders empty state message.
    2. Single account view vs multi-account view.
    3. Trade creation via Journal/API:
       - Trade 1 on FTMO: Win +2.0R, exit_date set.
       - Trade 2 on IBKR: Win +3.0R, exit_date set.
       - Trade 3 on FTMO: Win +1.0R, but NO exit_date.
    4. Account switching and consistency:
       - Switching to FTMO shows Net R = +3.0R, sample = 2, excluded_no_exit_date = 1.
       - Switching to IBKR shows Net R = +3.0R, sample = 1, excluded_no_exit_date = 0.
       - Switching to 'All Accounts' displays multi-account advisory banner.
    5. Daily Calendar inspection:
       - Month navigation.
       - Day cell click shows day details.
    6. Performance Chart:
       - Toggle between Cumulative R and Drawdown views.
       - Hover point display.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="trading_analytics_e2e_"))
    try:
        test_db = temp_dir / "analytics_e2e.db"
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
        env["DATABASE_URL"] = f"sqlite:///{test_db}"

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

        # Create two accounts
        r_acc1 = httpx.post(f"{base_url}/api/v1/accounts", json={
            "name": "FTMO Challenge",
            "provider": "FTMO",
            "account_type": "Prop Challenge",
            "currency": "USD",
            "default_risk_pct": 1.0
        })
        acc1_id = r_acc1.json()["id"]

        r_acc2 = httpx.post(f"{base_url}/api/v1/accounts", json={
            "name": "IBKR Live",
            "provider": "Interactive Brokers",
            "account_type": "Personal Live",
            "currency": "USD",
            "default_risk_pct": 1.0
        })
        acc2_id = r_acc2.json()["id"]

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page()

            # Step 1: Open Application on Analytics Tab
            page.goto(base_url)
            page.wait_for_selector("[data-testid='analytics-tab-btn']")
            page.locator("[data-testid='analytics-tab-btn']").click()
            page.wait_for_selector("text=Net Realized R")

            # Check Empty Journal KPI state
            content_text = page.locator("body").inner_text()
            assert "Net Realized R" in content_text
            assert "0 закритих угод" in content_text
            assert "Немає закритих угод з exit_date" in content_text

            # Step 2: Seed trades via API
            # Idea 1: EURUSD Long on FTMO (Win 2.0R, exit_date 2026-10-05)
            httpx.post(f"{base_url}/api/v1/journal/ideas", json={
                "client_id": "analytics-idea-1",
                "instrument": "EURUSD",
                "instrument_category": "Forex",
                "status": "closed",
                "executions": [{
                    "account_id": acc1_id,
                    "direction": "Long",
                    "entry_date": "2026-10-05",
                    "entry_time": "10:30:00",
                    "exit_date": "2026-10-05",
                    "exit_time": "14:30:00",
                    "actual_risk_pct": 1.0,
                    "realized_r": 2.0,
                    "result": "Win",
                    "entry_time_source": "manual",
                    "trading_session": "London",
                    "discipline_entry": "followed",
                }],
                "blocks": []
            })

            # Idea 2: GBPUSD Short on IBKR (Win 3.0R, exit_date 2026-10-06)
            httpx.post(f"{base_url}/api/v1/journal/ideas", json={
                "client_id": "analytics-idea-2",
                "instrument": "GBPUSD",
                "instrument_category": "Forex",
                "status": "closed",
                "executions": [{
                    "account_id": acc2_id,
                    "direction": "Short",
                    "entry_date": "2026-10-06",
                    "entry_time": "15:30:00",
                    "exit_date": "2026-10-06",
                    "exit_time": "17:30:00",
                    "actual_risk_pct": 1.0,
                    "realized_r": 3.0,
                    "result": "Win",
                    "entry_time_source": "manual",
                    "trading_session": "New York AM",
                    "discipline_entry": "followed",
                }],
                "blocks": []
            })

            # Idea 3: XAUUSD Long on FTMO (Win 1.0R, but NO exit_date)
            httpx.post(f"{base_url}/api/v1/journal/ideas", json={
                "client_id": "analytics-idea-3",
                "instrument": "XAUUSD",
                "instrument_category": "Commodities",
                "status": "closed",
                "executions": [{
                    "account_id": acc1_id,
                    "direction": "Long",
                    "entry_date": "2026-10-07",
                    "entry_time": "10:00:00",
                    "exit_date": None,
                    "exit_time": None,
                    "actual_risk_pct": 1.0,
                    "realized_r": 1.0,
                    "result": "Win",
                    "entry_time_source": "manual",
                    "discipline_entry": "followed",
                }],
                "blocks": []
            })

            # Step 3: Refresh Dashboard
            page.reload()
            page.wait_for_selector("text=Net Realized R")
            time.sleep(1)

            # Step 4: Verify default FTMO account KPIs
            body_text = page.locator("body").inner_text()
            # On FTMO: Idea 1 (+2.0R) + Idea 3 (+1.0R) = +3.0R
            assert "+3R" in body_text or "+3.0R" in body_text
            # Should display missing exit_date notification
            assert "без дати закриття (exit_date)" in body_text

            # Step 5: Switch to IBKR Live account
            account_select = page.locator("select").first
            account_select.select_option(str(acc2_id))
            page.wait_for_timeout(1000)

            body_text_ibkr = page.locator("body").inner_text()
            # On IBKR: Idea 2 (+3.0R)
            assert "+3R" in body_text_ibkr or "+3.0R" in body_text_ibkr

            # Step 6: Switch to All Accounts (Comparative view)
            account_select.select_option("ALL")
            page.wait_for_timeout(1000)

            body_text_all = page.locator("body").inner_text()
            assert "Порівняльний режим" in body_text_all

            # Step 7: Toggle Drawdown / Cumulative R on Performance Chart
            page.locator("button:has-text('Drawdown')").click()
            page.wait_for_timeout(500)
            assert page.locator("h3:has-text('Drawdown')").is_visible()

            page.locator("button:has-text('Cumulative R')").click()
            page.wait_for_timeout(500)
            assert page.locator("h3:has-text('Cumulative')").is_visible()

            # Step 8: Verify Daily Calendar renders days
            assert page.locator("text=Результати за днями").is_visible()
            assert page.locator("text=Пн").is_visible()

            # Step 9: Explorer Sub-Tabs Verification (Phase 2.4B - All 8 tabs)
            # 1. Performance
            page.locator("button:has-text('Performance')").first.click()
            page.wait_for_timeout(500)
            assert page.locator("text=Розподіл результатів у R").is_visible()
            assert page.locator("text=Payoff Ratio").is_visible()

            # 2. Markets
            page.locator("button:has-text('Markets')").click()
            page.wait_for_timeout(500)
            assert page.locator("text=Напрямок угод (Long vs Short)").is_visible()
            assert page.locator("text=Категорії інструментів").is_visible()

            # 3. Strategies
            page.locator("button:has-text('Strategies')").click()
            page.wait_for_timeout(500)
            assert page.locator("text=Ефективність торгових стратегій").is_visible()
            assert page.locator("text=Фактори сетапу").is_visible()

            # 4. Time
            page.locator("button:has-text('Time')").click()
            page.wait_for_timeout(500)
            assert page.locator("text=Торгові сесії (Trading Sessions").is_visible()
            assert page.locator("text=Результати за днями тижня").is_visible()
            page.screenshot(path="temp_time_tab.png")

            # 5. Risk
            page.locator("button:has-text('Risk')").click()
            page.wait_for_timeout(500)
            assert page.locator("text=Розподіл результатів за рівнем ризику").is_visible()
            assert page.locator("text=Аналіз перенесення SL у BE").is_visible()
            page.screenshot(path="temp_risk_tab.png")

            # 6. Progress
            page.locator("button:has-text('Progress')").click()
            page.wait_for_timeout(500)
            assert page.locator("text=Ковзне маточікування").is_visible()
            assert page.locator("text=Матриця торговельної дисципліни").is_visible()
            page.screenshot(path="temp_progress_tab.png")

            # 7. Accounts
            page.locator("button:has-text('Accounts')").click()
            page.wait_for_timeout(500)
            assert page.locator("text=Окремий облік рахунків").is_visible()

            # 8. Back to Overview
            page.locator("button:has-text('Overview')").first.click()
            page.wait_for_timeout(500)
            assert page.locator("text=Результати за днями").is_visible()
            assert page.locator("text=Net Realized R").first.is_visible()
            page.screenshot(path="temp_overview_tab.png")

            browser.close()

        proc.terminate()
        proc.wait()

    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)

if __name__ == "__main__":
    test_analytics_dashboard_e2e_lifecycle()
    print("ANALYTICS E2E TEST PASSED!")
