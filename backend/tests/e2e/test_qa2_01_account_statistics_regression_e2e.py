import os
import sys
import time
import shutil
import tempfile
import subprocess
import httpx
from pathlib import Path
from playwright.sync_api import sync_playwright

def test_qa2_01_account_statistics_regression_e2e():
    """
    E2E Verification for QA2-01: Account Statistics Regression
    1. Isolated SQLite database.
    2. Accounts:
       - Account A: -1.0R (1 trade: Loss)
       - Account B: +1.5R (1 trade: Win)
       - Account C: 0.0R (0 trades)
    3. Verify simultaneous display in DOM across 6 scenarios:
       1. Initial open of Accounts tab.
       2. Switching A -> B -> C -> A.
       3. Navigating Journal -> Accounts.
       4. Page refresh.
       5. Creating new execution (Trade on Acc C -> +2.0R, verifying A=-1R, B=+1.5R, C=+2R).
       6. Changing analytics period.
    4. Save screenshot artifacts for user review.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="trading_qa2_01_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "qa2_01.db"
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

        # 1. Run migrations on isolated test database
        mig_res = subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            env=env,
            capture_output=True,
            text=True
        )
        assert mig_res.returncode == 0, f"Alembic migration failed: {mig_res.stderr}"

        port = 8879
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
        time.sleep(1.5)

        # 2. Seed accounts
        # Acc A
        r_a = httpx.post(f"{base_url}/api/v1/accounts", json={
            "name": "Account A",
            "provider": "FTMO",
            "account_type": "Prop Challenge",
            "currency": "USD",
            "default_risk_pct": 1.0
        })
        assert r_a.status_code == 201
        acc_a = r_a.json()["id"]

        # Acc B
        r_b = httpx.post(f"{base_url}/api/v1/accounts", json={
            "name": "Account B",
            "provider": "FundedNext",
            "account_type": "Prop Challenge",
            "currency": "USD",
            "default_risk_pct": 1.0
        })
        assert r_b.status_code == 201
        acc_b = r_b.json()["id"]

        # Acc C
        r_c = httpx.post(f"{base_url}/api/v1/accounts", json={
            "name": "Account C",
            "provider": "Apex",
            "account_type": "Personal Live",
            "currency": "USD",
            "default_risk_pct": 1.0
        })
        assert r_c.status_code == 201
        acc_c = r_c.json()["id"]

        # Seed trades
        # Acc A: -1.0R
        r_t1 = httpx.post(f"{base_url}/api/v1/journal/ideas", json={
            "client_id": "idea-a",
            "instrument": "EURUSD",
            "title": "EURUSD Loss Execution",
            "status": "closed",
            "executions": [{
                "account_id": acc_a,
                "direction": "Long",
                "entry_date": "2026-10-10",
                "exit_date": "2026-10-10",
                "realized_r": -1.0,
                "result": "Lose",
                "actual_risk_pct": 1.0
            }]
        })
        assert r_t1.status_code == 201

        # Acc B: +1.5R
        r_t2 = httpx.post(f"{base_url}/api/v1/journal/ideas", json={
            "client_id": "idea-b",
            "instrument": "GBPUSD",
            "title": "GBPUSD Win Execution",
            "status": "closed",
            "executions": [{
                "account_id": acc_b,
                "direction": "Long",
                "entry_date": "2026-10-10",
                "exit_date": "2026-10-10",
                "realized_r": 1.5,
                "result": "Win",
                "actual_risk_pct": 1.0
            }]
        })
        assert r_t2.status_code == 201

        # Acc C: 0 trades initially

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1400, "height": 900})

            # Helper to inspect DOM metrics of the 3 cards
            def get_card_metrics():
                cards = page.locator("div.grid.grid-cols-1.md\\:grid-cols-2.lg\\:grid-cols-3 > div")
                count = cards.count()
                metrics = []
                for i in range(count):
                    text = cards.nth(i).inner_text()
                    metrics.append(text)
                return metrics

            # ---------------------------------------------------------
            # SCENARIO 1: Initial Open of Accounts Tab
            # ---------------------------------------------------------
            page.goto(base_url)
            page.wait_for_selector("[data-testid='analytics-tab-btn']").click()
            page.wait_for_timeout(800)

            # Click Accounts tab in Analytics
            page.locator("button:has-text('Accounts')").click()
            page.wait_for_selector("[data-testid='account-card-name']")
            page.wait_for_timeout(800)

            # Capture initial screenshot
            page.screenshot(path=str(artifacts_dir / "qa2_01_01_initial_accounts_simultaneous_stats.png"))

            metrics_s1 = get_card_metrics()
            assert len(metrics_s1) == 3, f"Expected 3 cards, got {len(metrics_s1)}"
            # Card 0 (Account A): -1R, 1 trade, 0% winrate
            assert "Account A" in metrics_s1[0]
            assert "-1R" in metrics_s1[0]
            assert "0%" in metrics_s1[0]
            # Card 1 (Account B): +1.5R, 1 trade, 100% winrate
            assert "Account B" in metrics_s1[1]
            assert "+1.5R" in metrics_s1[1]
            assert "100%" in metrics_s1[1]
            # Card 2 (Account C): 0R, 0 trades, N/A winrate
            assert "Account C" in metrics_s1[2]
            assert "0R" in metrics_s1[2]
            assert "0(0W/0L)" in metrics_s1[2]

            # ---------------------------------------------------------
            # SCENARIO 2: Switching A -> B -> C -> A
            # ---------------------------------------------------------
            # Click Card B
            page.locator("div.grid.grid-cols-1.md\\:grid-cols-2.lg\\:grid-cols-3 > div").nth(1).click()
            page.wait_for_timeout(600)
            metrics_b = get_card_metrics()
            assert "-1R" in metrics_b[0], "Card A lost stats when B selected"
            assert "+1.5R" in metrics_b[1], "Card B has wrong stats"
            assert "0R" in metrics_b[2], "Card C lost stats when B selected"
            assert "✓ Обраний рахунок" in metrics_b[1]

            # Click Card C
            page.locator("div.grid.grid-cols-1.md\\:grid-cols-2.lg\\:grid-cols-3 > div").nth(2).click()
            page.wait_for_timeout(600)
            metrics_c = get_card_metrics()
            assert "-1R" in metrics_c[0], "Card A lost stats when C selected"
            assert "+1.5R" in metrics_c[1], "Card B lost stats when C selected"
            assert "0R" in metrics_c[2], "Card C has wrong stats"
            assert "✓ Обраний рахунок" in metrics_c[2]

            # Click Card A
            page.locator("div.grid.grid-cols-1.md\\:grid-cols-2.lg\\:grid-cols-3 > div").nth(0).click()
            page.wait_for_timeout(600)
            metrics_a = get_card_metrics()
            assert "-1R" in metrics_a[0], "Card A has wrong stats"
            assert "+1.5R" in metrics_a[1], "Card B lost stats when A re-selected"
            assert "0R" in metrics_a[2], "Card C lost stats when A re-selected"
            assert "✓ Обраний рахунок" in metrics_a[0]

            # Capture switching screenshot
            page.screenshot(path=str(artifacts_dir / "qa2_01_02_after_switching_accounts.png"))

            # ---------------------------------------------------------
            # SCENARIO 3: Transition Journal -> Accounts
            # ---------------------------------------------------------
            page.locator("[data-testid='journal-tab-btn']").click()
            page.wait_for_selector("table tbody tr")
            page.wait_for_timeout(500)

            # Return to Analytics -> Accounts
            page.locator("[data-testid='analytics-tab-btn']").click()
            page.wait_for_timeout(500)
            page.locator("button:has-text('Accounts')").click()
            page.wait_for_timeout(800)

            metrics_s3 = get_card_metrics()
            assert "-1R" in metrics_s3[0]
            assert "+1.5R" in metrics_s3[1]
            assert "0R" in metrics_s3[2]

            # ---------------------------------------------------------
            # SCENARIO 4: Page Refresh
            # ---------------------------------------------------------
            page.reload()
            page.wait_for_selector("[data-testid='analytics-tab-btn']")
            page.locator("button:has-text('Accounts')").click()
            page.wait_for_timeout(800)

            metrics_s4 = get_card_metrics()
            assert "-1R" in metrics_s4[0]
            assert "+1.5R" in metrics_s4[1]
            assert "0R" in metrics_s4[2]

            # ---------------------------------------------------------
            # SCENARIO 5: Creating an Execution on Account C
            # ---------------------------------------------------------
            r_t3 = httpx.post(f"{base_url}/api/v1/journal/ideas", json={
                "client_id": "idea-c",
                "instrument": "NAS100",
                "title": "NAS100 Win Execution for Acc C",
                "status": "closed",
                "executions": [{
                    "account_id": acc_c,
                    "direction": "Long",
                    "entry_date": "2026-10-12",
                    "exit_date": "2026-10-12",
                    "realized_r": 2.0,
                    "result": "Win",
                    "actual_risk_pct": 1.0
                }]
            })
            assert r_t3.status_code == 201

            # Refresh accounts in UI
            page.reload()
            page.wait_for_selector("[data-testid='analytics-tab-btn']")
            page.locator("button:has-text('Accounts')").click()
            page.wait_for_timeout(800)

            metrics_s5 = get_card_metrics()
            # Card A: -1R
            assert "-1R" in metrics_s5[0]
            # Card B: +1.5R
            assert "+1.5R" in metrics_s5[1]
            # Card C: +2R (updated from 0R!)
            assert "+2R" in metrics_s5[2]
            assert "1(1W/0L)" in metrics_s5[2]
            assert "100%" in metrics_s5[2]

            # Capture updated execution screenshot
            page.screenshot(path=str(artifacts_dir / "qa2_01_03_after_creating_execution_acc_c.png"))

            # ---------------------------------------------------------
            # SCENARIO 6: Period Change in Analytics
            # ---------------------------------------------------------
            # Select 30d date preset
            page.locator("[data-testid='date-preset-30d']").click()
            page.wait_for_timeout(800)

            metrics_s6 = get_card_metrics()
            assert "-1R" in metrics_s6[0]
            assert "+1.5R" in metrics_s6[1]
            assert "+2R" in metrics_s6[2]

            page.screenshot(path=str(artifacts_dir / "qa2_01_04_period_preset_applied.png"))

            browser.close()

    finally:
        try:
            proc.terminate()
            proc.wait(timeout=5)
        except Exception:
            pass
        shutil.rmtree(temp_dir, ignore_errors=True)
