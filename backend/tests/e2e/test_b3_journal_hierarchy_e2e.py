import os
import sys
import time
import shutil
import tempfile
import subprocess
import httpx
from pathlib import Path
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

def test_b3_journal_execution_hierarchy_e2e():
    """
    E2E Verification for B3: Journal Execution Hierarchy:
    1. Isolated SQLite database.
    2. Ideas with 1 execution vs multi-execution (2 executions on different accounts).
    3. Hierarchy rendering:
       - Idea main row has Instrument, Strategy/Direction, Executions count, Status (Open/Closed/Mixed).
       - Chevron expand/collapse reveals nested execution table.
       - Execution table displays Account (disambiguated if duplicate names), Direction, Risk %, Plan RR, Realized R, PnL %, Result, Exit Reason, Exit Date.
       - Disambiguated duplicate account display formatting.
       - Anomaly detection: Execution with +1R / Lose shows warning badge 'Потребує перевірки'.
       - Mixed status & Mixed direction properly reflected at idea row level.
       - Specific Close Trade triggers for the target execution.
    4. Save screenshots to conversation artifact folder.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="trading_b3_qa_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    try:
        test_db = temp_dir / "b3_qa.db"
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

        port = 8896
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

        # 1. Create duplicate accounts to test name disambiguation
        r1 = httpx.post(f"{base_url}/api/v1/accounts", json={
            "name": "FTMO Challenge 100k",
            "provider": "FTMO",
            "account_type": "Prop Challenge",
            "currency": "USD",
            "default_risk_pct": 1.0
        })
        acc1_id = r1.json()["id"]

        r2 = httpx.post(f"{base_url}/api/v1/accounts", json={
            "name": "FTMO Challenge 100k",
            "provider": "FTMO",
            "account_type": "Prop Challenge",
            "currency": "USD",
            "default_risk_pct": 0.5
        })
        acc2_id = r2.json()["id"]

        r3 = httpx.post(f"{base_url}/api/v1/accounts", json={
            "name": "Apex 50k Funded",
            "provider": "Apex",
            "account_type": "Personal Live",
            "currency": "USD",
            "default_risk_pct": 0.75
        })
        acc3_id = r3.json()["id"]

        # 2. Idea 1: Single execution (Open)
        r_idea1 = httpx.post(f"{base_url}/api/v1/journal/ideas", json={
            "client_id": "b3-client-idea-1",
            "instrument": "EURUSD",
            "title": "EURUSD London Breakout",
            "status": "open",
            "strategy_version": "Breakout v1",
            "executions": [
                {
                    "account_id": acc1_id,
                    "direction": "Long",
                    "entry_date": "2026-10-13",
                    "entry_time": "08:30:00",
                    "actual_risk_pct": 1.0,
                    "planned_rr": 2.5,
                    "result": "Open"
                }
            ],
            "blocks": [{"section": "analysis", "content": "Clean liquidity sweep"}]
        })
        idea1_id = r_idea1.json()["id"]

        # 3. Idea 2: Multi-execution (2 executions: 1 Open on acc1, 1 Closed on acc2 -> Mixed Status & Mixed Direction)
        r_idea2 = httpx.post(f"{base_url}/api/v1/journal/ideas", json={
            "client_id": "b3-client-idea-2",
            "instrument": "NAS100",
            "title": "NAS100 Range Boundary Hedge",
            "status": "open",
            "strategy_version": "SMC OrderFlow",
            "executions": [
                {
                    "account_id": acc1_id,
                    "direction": "Long",
                    "entry_date": "2026-10-13",
                    "entry_time": "09:00:00",
                    "actual_risk_pct": 0.5,
                    "planned_rr": 3.0,
                    "realized_r": 2.0,
                    "calculated_pnl_pct": 1.0,
                    "result": "Win",
                    "exit_reason": "Take Profit",
                    "exit_date": "2026-10-13"
                },
                {
                    "account_id": acc2_id,
                    "direction": "Short",
                    "entry_date": "2026-10-13",
                    "entry_time": "09:05:00",
                    "actual_risk_pct": 0.5,
                    "planned_rr": 2.0,
                    "result": "Open"
                }
            ],
            "blocks": [{"section": "analysis", "content": "Hedging both extremities"}]
        })
        idea2_id = r_idea2.json()["id"]

        # 4. Idea 3: Historical anomaly execution (+1R with Lose result, simulating Execution #4 anomaly)
        r_idea3 = httpx.post(f"{base_url}/api/v1/journal/ideas", json={
            "client_id": "b3-client-idea-3",
            "instrument": "BTCUSDT",
            "title": "BTC Historical Anomaly Test",
            "status": "closed",
            "strategy_version": "Pullback v2",
            "executions": [
                {
                    "account_id": acc3_id,
                    "direction": "Long",
                    "entry_date": "2026-10-10",
                    "entry_time": "14:00:00",
                    "actual_risk_pct": 1.0,
                    "planned_rr": 2.0,
                    "realized_r": 1.0,
                    "calculated_pnl_pct": 1.0,
                    "result": "Lose",  # ANOMALY: +1.0R but Lose
                    "exit_date": "2026-10-10"
                }
            ],
            "blocks": [{"section": "analysis", "content": "Testing anomaly warning badge"}]
        })
        idea3_id = r_idea3.json()["id"]

        # Simulate historical unmigrated Execution #4 anomaly in the test db directly:
        import sqlite3
        conn = sqlite3.connect(test_db)
        cur = conn.cursor()
        cur.execute("UPDATE executions SET result = 'Lose', realized_r = 1.0, calculated_pnl_pct = 1.0 WHERE idea_id = ?", (idea3_id,))
        conn.commit()

        # 5. Idea 4: Missed idea (verifying distinct Missed status in UI)
        r_idea4 = httpx.post(f"{base_url}/api/v1/journal/ideas", json={
            "client_id": "b3-client-idea-4-missed",
            "instrument": "XAUUSD",
            "title": "XAUUSD Missed Limit Order",
            "status": "missed",
            "strategy_version": "SupplyDemand",
            "executions": [
                {
                    "account_id": acc1_id,
                    "direction": "Short",
                    "entry_date": "2026-10-13",
                    "entry_time": "11:00:00",
                    "actual_risk_pct": 0.5,
                    "planned_rr": 3.0,
                    "result": "Missed"
                }
            ],
            "blocks": [{"section": "analysis", "content": "Price fell 2 pips short of limit order"}]
        })
        idea4_id = r_idea4.json()["id"]
        conn.close()

        # 6. Playwright Browser Tests
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1400, "height": 900})

            # Navigate to Journal
            page.goto(base_url)
            page.wait_for_selector("[data-testid='journal-tab-btn']")
            page.locator("[data-testid='journal-tab-btn']").click()
            page.wait_for_selector(f"[data-testid='journal-idea-row-{idea1_id}']")

            # Screenshot 1: Initial Journal Overview with Ideas hierarchy collapsed
            page.screenshot(path=str(artifacts_dir / "01_b3_journal_overview_collapsed.png"))

            # Verify Idea 1 (Single execution, Open)
            row_idea1 = page.locator(f"[data-testid='journal-idea-row-{idea1_id}']")
            assert "EURUSD" in row_idea1.inner_text()
            assert "1 exec" in row_idea1.inner_text()
            assert ("In Progress" in row_idea1.inner_text() or "Open" in row_idea1.inner_text())
            assert "Breakout v1" in row_idea1.inner_text()

            # Verify Idea 2 (Multi-execution, Mixed Direction & Mixed Status)
            row_idea2 = page.locator(f"[data-testid='journal-idea-row-{idea2_id}']")
            assert "NAS100" in row_idea2.inner_text()
            assert "2 execs" in row_idea2.inner_text()
            assert "Mixed" in row_idea2.inner_text()

            # Verify Idea 4 (Single execution, Missed)
            row_idea4 = page.locator(f"[data-testid='journal-idea-row-{idea4_id}']")
            assert "XAUUSD" in row_idea4.inner_text()
            assert "1 exec" in row_idea4.inner_text()
            assert "Missed" in row_idea4.inner_text()
            assert "Closed" not in row_idea4.inner_text()

            # Expand Idea 2 (Multi-execution)
            row_idea2.locator("button[aria-label*='Toggle idea']").click()
            page.wait_for_selector("[data-testid*='execution-row-']")
            page.wait_for_timeout(300)

            # Screenshot 2: Multi-execution idea expanded
            page.screenshot(path=str(artifacts_dir / "02_b3_idea_multi_execution_expanded.png"))

            # Verify nested executions for Idea 2
            exec2_subtable = page.locator("[data-testid^='execution-row-']")
            assert exec2_subtable.count() >= 2
            exec2_text = exec2_subtable.first.inner_text()
            # Disambiguated duplicate account name with #ID
            assert f"#{acc1_id}" in exec2_text
            assert "Take Profit" in exec2_text
            assert "+2R" in exec2_text or "2R" in exec2_text
            assert "Win" in exec2_text

            # Second execution has Open result with Close Trade button
            exec2_second_text = exec2_subtable.nth(1).inner_text()
            assert f"#{acc2_id}" in exec2_second_text
            assert "Open" in exec2_second_text

            # Expand Idea 3 (Anomaly +1R / Lose)
            row_idea3 = page.locator(f"[data-testid='journal-idea-row-{idea3_id}']")
            row_idea3.locator("button[aria-label*='Toggle idea']").click()
            page.wait_for_timeout(300)

            # Screenshot 3: Anomaly badge displayed
            page.screenshot(path=str(artifacts_dir / "03_b3_anomaly_badge_inspected.png"))

            # Verify Anomaly Badge is visible
            anomaly_badge = page.locator("[data-testid*='anomaly-badge-']")
            assert anomaly_badge.is_visible()
            assert "Потребує перевірки" in anomaly_badge.inner_text()

            # Test Quick Close execution action directly from nested row
            open_exec_qc_btn = page.locator(f"[data-testid='quick-close-btn-{r_idea2.json()['executions'][1]['id']}']")
            assert open_exec_qc_btn.is_visible()
            open_exec_qc_btn.click()
            page.wait_for_selector("[data-testid='quick-close-modal']")

            # Screenshot 4: Quick Close Modal opened for target execution
            page.screenshot(path=str(artifacts_dir / "04_b3_quick_close_from_nested_execution.png"))

            # Close modal
            page.locator("[data-testid='quick-close-close-btn']").click()
            page.wait_for_selector("[data-testid='quick-close-modal']", state="hidden")

            browser.close()

    finally:
        proc.terminate()
        proc.wait()
        try:
            shutil.rmtree(temp_dir, ignore_errors=True)
        except Exception:
            pass

if __name__ == "__main__":
    test_b3_journal_execution_hierarchy_e2e()
    print("ALL B3 E2E TESTS PASSED!")
