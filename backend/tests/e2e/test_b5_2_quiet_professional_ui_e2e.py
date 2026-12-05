import os
import sys
import tempfile
import subprocess
import time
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
    return False

def test_b5_2_quiet_professional_ui_screenshots():
    temp_dir = Path(tempfile.mkdtemp(prefix="trading_b5_2_ui_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "b5_2_qa.db"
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
        assert wait_for_server(f"{base_url}/api/health"), "Backend failed to launch"

        # 2. Seed accounts
        r_acc1 = httpx.post(f"{base_url}/api/v1/accounts", json={
            "name": "FTMO Challenge 100k",
            "provider": "FTMO",
            "account_type": "Prop Challenge",
            "initial_balance": 100000,
            "currency": "USD",
            "default_risk_pct": 0.5,
            "is_active": True
        })
        assert r_acc1.status_code in (200, 201), f"Account 1 creation failed: {r_acc1.text}"
        acc1 = r_acc1.json()

        r_acc2 = httpx.post(f"{base_url}/api/v1/accounts", json={
            "name": "Personal Live Scalp",
            "provider": "Binance",
            "account_type": "Personal Live",
            "initial_balance": 25000,
            "currency": "USD",
            "default_risk_pct": 1.0,
            "is_active": True
        })
        assert r_acc2.status_code in (200, 201), f"Account 2 creation failed: {r_acc2.text}"
        acc2 = r_acc2.json()

        # Seed challenge rules version and account profile
        r_rule_ver = httpx.post(f"{base_url}/api/v1/challenge-rules/versions", json={
            "provider_id": "FTMO",
            "program_id": "standard",
            "phase_id": "step_1",
            "rule_version_id": "ftmo_std_v2_2026",
            "effective_from": "2026-01-01",
            "parameters": {
                "profit_target_pct": {"state": "known", "numeric_value": 10.0},
                "daily_loss_limit_pct": {"state": "known", "numeric_value": 5.0},
                "max_loss_limit_pct": {"state": "known", "numeric_value": 10.0},
                "drawdown_calc_type": {"state": "known", "text_value": "balance"},
                "weekend_holding": {"state": "known", "boolean_value": True}
            },
            "sources": [
                {
                    "source_id": "ftmo_official_faq",
                    "source_type": "official_faq",
                    "source_url": "https://ftmo.com/en/faq",
                    "document_clause": "Standard Trading Objectives Section 2.1"
                }
            ],
            "verification_status": "human_verified",
            "verifier_notes": "Official FTMO 2026 terms verified",
            "is_published": False
        })
        assert r_rule_ver.status_code == 201, r_rule_ver.text
        rule_ver_data = r_rule_ver.json()
        rule_ver_id = rule_ver_data["id"]

        r_pub = httpx.post(f"{base_url}/api/v1/challenge-rules/versions/{rule_ver_data['rule_version_id']}/publish")
        assert r_pub.status_code == 200, r_pub.text

        r_prof = httpx.post(f"{base_url}/api/v1/accounts/{acc1['id']}/challenge-profile", json={
            "account_id": acc1['id'],
            "provider_id": "FTMO",
            "program_id": "standard",
            "phase_id": "step_1",
            "account_size": 100000,
            "applied_rule_version_id": rule_ver_id,
            "purchase_date": "2026-09-01",
            "activation_date": "2026-09-02",
            "is_rule_pinned": True
        })
        assert r_prof.status_code == 201, r_prof.text

        # 3. Seed realistic trades in Journal
        # Trade 1: Win (+2.4R)
        r_t1 = httpx.post(f"{base_url}/api/v1/journal/ideas", json={
            "client_id": "test-idea-1",
            "title": "EURUSD London Breakout",
            "instrument": "EURUSD",
            "status": "closed",
            "executions": [
                {
                    "account_id": acc1["id"],
                    "direction": "Long",
                    "entry_date": "2026-10-10",
                    "entry_time": "10:30",
                    "exit_date": "2026-10-10",
                    "exit_time": "14:45",
                    "actual_risk_pct": 0.5,
                    "planned_rr": 2.5,
                    "realized_r": 2.4,
                    "calculated_pnl_pct": 1.2,
                    "pnl_amount": 1200.0,
                    "result": "Win",
                    "exit_reason": "Take Profit hit",
                    "management_tags": ["SL to BE", "Partial TP"]
                }
            ]
        })
        assert r_t1.status_code == 201, r_t1.text

        # Trade 2: Loss (-1.0R)
        r_t2 = httpx.post(f"{base_url}/api/v1/journal/ideas", json={
            "client_id": "test-idea-2",
            "title": "NQ Asian High Fakeout",
            "instrument": "NQ",
            "status": "closed",
            "executions": [
                {
                    "account_id": acc2["id"],
                    "direction": "Short",
                    "entry_date": "2026-10-11",
                    "entry_time": "16:30",
                    "exit_date": "2026-10-11",
                    "exit_time": "17:15",
                    "actual_risk_pct": 1.0,
                    "planned_rr": 3.0,
                    "realized_r": -1.0,
                    "calculated_pnl_pct": -1.0,
                    "pnl_amount": -250.0,
                    "result": "Lose",
                    "exit_reason": "Stop Loss hit",
                    "management_tags": []
                }
            ]
        })
        assert r_t2.status_code == 201, r_t2.text

        # Trade 3: BE (0.0R)
        r_t3 = httpx.post(f"{base_url}/api/v1/journal/ideas", json={
            "client_id": "test-idea-3",
            "title": "BTC Bull Flag Scalp",
            "instrument": "BTCUSDT",
            "status": "closed",
            "executions": [
                {
                    "account_id": acc2["id"],
                    "direction": "Long",
                    "entry_date": "2026-10-12",
                    "entry_time": "19:00",
                    "exit_date": "2026-10-12",
                    "exit_time": "20:30",
                    "actual_risk_pct": 1.0,
                    "planned_rr": 2.0,
                    "realized_r": 0.0,
                    "calculated_pnl_pct": 0.0,
                    "pnl_amount": 0.0,
                    "result": "BE",
                    "exit_reason": "Closed at Breakeven",
                    "management_tags": ["SL to BE"]
                }
            ]
        })
        assert r_t3.status_code == 201, r_t3.text

        # 4. Launch Playwright & Capture B5.2 Quiet Professional Screens
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page(viewport={"width": 1440, "height": 950})
            page.goto(base_url)
            page.wait_for_timeout(1500)

            # 1. Capture Journal Page
            page.locator("[data-testid='journal-tab-btn']").click()
            page.wait_for_timeout(1000)
            page.screenshot(path=str(artifacts_dir / "01_b5_2_journal_quiet_professional.png"))

            # 2. Expand Executions in Journal
            expand_btn = page.locator("button[aria-label^='Toggle idea']").first
            if expand_btn.is_visible():
                expand_btn.click()
                page.wait_for_timeout(600)
                page.screenshot(path=str(artifacts_dir / "02_b5_2_journal_nested_executions.png"))

            # 3. Capture Analytics Overview
            page.locator("[data-testid='analytics-tab-btn']").click()
            page.wait_for_timeout(1000)
            page.screenshot(path=str(artifacts_dir / "03_b5_2_analytics_overview_graphite.png"))

            # 4. Capture Analytics Accounts Tab
            page.click('button:has-text("Accounts")')
            page.wait_for_timeout(1000)
            page.screenshot(path=str(artifacts_dir / "04_b5_2_analytics_accounts_explorer.png"))

            # 5. Open AccountModal (Edit account)
            page.locator('[data-testid^="edit-account-btn-"]').first.click()
            page.wait_for_timeout(600)
            page.screenshot(path=str(artifacts_dir / "05_b5_2_account_modal_graphite.png"))
            page.locator('[data-testid="cancel-account-btn"]').click()
            page.wait_for_timeout(400)

            # 6. Open FullRulesDetailModal
            page.locator('[data-testid^="view-full-rules-btn-"]').first.click()
            page.wait_for_timeout(600)
            page.screenshot(path=str(artifacts_dir / "06_b5_2_full_rules_detail_modal_graphite.png"))
            page.locator('[data-testid="close-full-rules-modal-btn"]').click()
            page.wait_for_timeout(400)

            # 7. Capture Analytics Risk Tab
            page.click('button:has-text("Risk")')
            page.wait_for_timeout(800)
            page.screenshot(path=str(artifacts_dir / "07_b5_2_analytics_risk_tab.png"))

            # 8. Capture Analytics Progress Tab
            page.click('button:has-text("Progress")')
            page.wait_for_timeout(800)
            page.screenshot(path=str(artifacts_dir / "08_b5_2_analytics_progress_tab.png"))

            # 9. Capture Analytics Markets Tab
            page.click('button:has-text("Markets")')
            page.wait_for_timeout(800)
            page.screenshot(path=str(artifacts_dir / "09_b5_2_analytics_markets_tab.png"))

            # 10. Capture Analytics Strategies Tab
            page.click('button:has-text("Strategies")')
            page.wait_for_timeout(800)
            page.screenshot(path=str(artifacts_dir / "10_b5_2_analytics_strategies_tab.png"))

            browser.close()

    finally:
        try:
            proc.terminate()
            proc.wait(timeout=3)
        except Exception:
            pass
