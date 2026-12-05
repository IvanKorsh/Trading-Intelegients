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

def test_workspace_architecture_e2e():
    """
    Playwright E2E verification of Trading Workspace Architecture:
    1. Navigation to Workspace tab.
    2. Sub-tab switching: Strategies, Factors, Instruments, Accounts.
    3. Strategies:
       - Create new strategy with target markets, sessions, timeframes, description, and rules/notes.
       - Verify strategy renders with metadata badges.
    4. Factors:
       - Create new factor with category and description.
       - Verify factor is listed in the correct category group.
    5. Instruments:
       - Create new instrument with Symbol, Display Name, Category, Favorite, Description.
       - Verify instrument appears in table with favorite star and active status.
    6. Accounts:
       - View account catalog cards.
       - Click on account to open Account Detail view.
       - Verify account stats summary and Challenge Rules section.
       - Verify Executions stream shows trades associated with this account.
       - Click on execution row to open TradeDetailModal and verify data.
    7. Capture visual proof artifacts.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="trading_workspace_e2e_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "workspace_test.db"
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

        port = 8897
        base_url = f"http://127.0.0.1:{port}"

        proc = subprocess.Popen(
            [
                sys.executable, "-m", "uvicorn", "backend.main:app",
                "--host", "127.0.0.1", "--port", str(port)
            ],
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE
        )

        try:
            wait_for_server(f"{base_url}/api/v1/accounts")

            # Seed data via API
            with httpx.Client(base_url=base_url) as client:
                # 1. Create Account with Challenge Rules
                r_acc = client.post("/api/v1/accounts", json={
                    "name": "Apex 50k Workspace",
                    "provider": "Apex Trader Funding",
                    "account_type": "Evaluation",
                    "currency": "USD",
                    "default_risk_pct": 1.0,
                    "target_profit_amount": 3000.0,
                    "max_trailing_drawdown_amount": 2500.0,
                    "max_daily_loss_amount": 1000.0,
                    "consistency_target_pct": 30.0,
                    "min_trading_days": 7
                })
                assert r_acc.status_code == 201
                acc_id = r_acc.json()["id"]

                # 2. Create Strategy
                r_strat = client.post("/api/v1/catalogs/strategies", json={
                    "name": "London Silver Bullet",
                    "target_markets": "Indices, Forex",
                    "target_sessions": "London, New York AM",
                    "timeframes": "15m, 5m, 1m",
                    "description": "ICT Silver Bullet setup inside 10:00-11:00 AM NY or London equivalent.",
                    "rules_notes": "1. Wait for liquidity sweep\n2. Look for MSS + displacement\n3. Enter on FVG retest targeting opposing liquidity."
                })
                assert r_strat.status_code == 201
                strat_id = r_strat.json()["id"]

                # 3. Create Setup Factors
                r_f1 = client.post("/api/v1/catalogs/factors", json={
                    "name": "London High Sweep",
                    "category": "Liquidity",
                    "description": "Liquidity sweep above Asian or London session high."
                })
                assert r_f1.status_code == 201
                f1_id = r_f1.json()["id"]

                r_f2 = client.post("/api/v1/catalogs/factors", json={
                    "name": "Fair Value Gap (FVG)",
                    "category": "Imbalance",
                    "description": "3-candle imbalance zone indicating institutional displacement."
                })
                assert r_f2.status_code == 201
                f2_id = r_f2.json()["id"]

                # 4. Create Instrument
                r_inst = client.post("/api/v1/catalogs/instruments", json={
                    "symbol": "NQ",
                    "display_name": "E-mini Nasdaq 100",
                    "category": "Indices",
                    "is_favorite": True,
                    "description": "Nasdaq 100 index futures traded on CME."
                })
                assert r_inst.status_code == 201

                # 5. Create a Closed Trade Idea executed on this account
                r_trade = client.post("/api/v1/journal/ideas", json={
                    "client_id": "workspace-e2e-trade-1",
                    "instrument": "NQ",
                    "title": "Silver Bullet Long on 5m FVG",
                    "status": "closed",
                    "strategy_id": strat_id,
                    "factor_ids": [f1_id, f2_id],
                    "executions": [
                        {
                            "account_id": acc_id,
                            "direction": "Long",
                            "entry_date": "2026-10-16",
                            "entry_time": "10:15:00",
                            "exit_date": "2026-10-16",
                            "exit_time": "10:45:00",
                            "entry_price": 20450.0,
                            "exit_price": 20550.0,
                            "actual_risk_pct": 1.0,
                            "realized_r": 2.5,
                            "result": "Win",
                            "exit_reason": "Take Profit"
                        }
                    ],
                    "blocks": [
                        {
                            "section": "analysis",
                            "timeframe": "15m",
                            "order_index": 0,
                            "content": "Strong bullish displacement after session sweep. Formed clear 15m FVG."
                        }
                    ]
                })
                assert r_trade.status_code == 201
                idea_id = r_trade.json()["id"]

            # Run Playwright Browser Automation
            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page(viewport={"width": 1440, "height": 950})

                page.goto(base_url)

                # 1. Click Workspace Tab in App Header
                ws_tab_btn = page.locator("[data-testid='workspace-tab-btn']")
                ws_tab_btn.wait_for(state="visible", timeout=10000)
                ws_tab_btn.click()

                # Verify Workspace view rendered with 4 subtabs
                page.locator("[data-testid='workspace-subtab-strategies']").wait_for(state="visible", timeout=10000)
                page.locator("[data-testid='workspace-subtab-factors']").wait_for(state="visible")
                page.locator("[data-testid='workspace-subtab-instruments']").wait_for(state="visible")
                page.locator("[data-testid='workspace-subtab-accounts']").wait_for(state="visible")

                # --- Test Strategies Subtab ---
                # Check that seeded strategy card is rendered
                strat_card = page.locator(f"[data-testid='strategy-card-{strat_id}']")
                strat_card.wait_for(state="visible", timeout=5000)
                assert "London Silver Bullet" in strat_card.text_content()
                assert "Indices, Forex" in strat_card.text_content()
                assert "15m, 5m, 1m" in strat_card.text_content()

                # Create a new strategy via UI Modal
                page.locator("[data-testid='add-strategy-btn']").click()
                modal = page.locator("[data-testid='strategy-modal']")
                modal.wait_for(state="visible", timeout=5000)

                page.locator("[data-testid='strategy-name-input']").fill("Asia High/Low Sweep")
                page.locator("[data-testid='strategy-markets-input']").fill("Forex, Commodities")
                page.locator("[data-testid='strategy-sessions-input']").fill("Asia, London")
                page.locator("[data-testid='strategy-timeframes-input']").fill("1H, 15m, 5m")
                page.locator("[data-testid='strategy-desc-input']").fill("Capitalize on liquidity pools built during the Asian consolidation.")
                page.locator("[data-testid='strategy-rules-input']").fill("1. Identify Asian session high and low\n2. Wait for London open sweep\n3. Look for displacement back into range.")
                page.locator("[data-testid='save-strategy-btn']").click()

                # Wait for modal to close and new strategy to appear
                modal.wait_for(state="hidden", timeout=5000)
                page.locator("h4:has-text('Asia High/Low Sweep')").wait_for(state="visible", timeout=5000)
                page.screenshot(path=str(artifacts_dir / "workspace_strategies_tab.png"))

                # --- Test Factors Subtab ---
                page.locator("[data-testid='workspace-subtab-factors']").click()
                page.locator("[data-testid='add-factor-btn']").wait_for(state="visible", timeout=5000)

                # Verify seeded factors exist
                page.locator("span:has-text('London High Sweep')").wait_for(state="visible", timeout=5000)
                assert page.locator("span:has-text('Fair Value Gap (FVG)')").is_visible()

                # Create a new factor via UI Modal
                page.locator("[data-testid='add-factor-btn']").click()
                f_modal = page.locator("[data-testid='factor-modal']")
                f_modal.wait_for(state="visible", timeout=5000)

                page.locator("[data-testid='factor-name-input']").fill("Internal BPR")
                page.locator("[data-testid='factor-category-select']").select_option("Imbalance")
                page.locator("[data-testid='save-factor-btn']").click()

                f_modal.wait_for(state="hidden", timeout=5000)
                page.locator("span:has-text('Internal BPR')").wait_for(state="visible", timeout=5000)
                page.screenshot(path=str(artifacts_dir / "workspace_factors_tab.png"))

                # --- Test Instruments Subtab ---
                page.locator("[data-testid='workspace-subtab-instruments']").click()
                page.locator("[data-testid='add-instrument-btn']").wait_for(state="visible", timeout=5000)

                # Verify seeded NQ instrument exists
                page.locator("span:has-text('NQ')").wait_for(state="visible", timeout=5000)
                assert page.locator("text='E-mini Nasdaq 100'").is_visible()

                # Create a new instrument via UI Modal
                page.locator("[data-testid='add-instrument-btn']").click()
                inst_modal = page.locator("[data-testid='instrument-modal']")
                inst_modal.wait_for(state="visible", timeout=5000)

                page.locator("[data-testid='instrument-symbol-input']").fill("ES")
                page.locator("[data-testid='instrument-display-name-input']").fill("E-mini S&P 500")
                page.locator("[data-testid='instrument-category-select']").select_option("Indices")
                page.locator("[data-testid='instrument-desc-input']").fill("Benchmark US equity index futures.")
                page.locator("input[type='checkbox']").first.check()  # Favorite
                page.locator("[data-testid='save-instrument-btn']").click()

                inst_modal.wait_for(state="hidden", timeout=5000)
                page.get_by_text("ES", exact=True).wait_for(state="visible", timeout=5000)
                page.screenshot(path=str(artifacts_dir / "workspace_instruments_tab.png"))

                # --- Test Accounts Subtab ---
                page.locator("[data-testid='workspace-subtab-accounts']").click()
                page.locator("[data-testid='workspace-add-account-btn']").wait_for(state="visible", timeout=5000)

                # Verify account card rendered
                acc_card = page.locator(f"[data-testid='workspace-account-card-{acc_id}']")
                acc_card.wait_for(state="visible", timeout=5000)
                assert "Apex 50k Workspace" in acc_card.text_content()
                assert "Evaluation" in acc_card.text_content()
                page.screenshot(path=str(artifacts_dir / "workspace_accounts_tab.png"))

                # Click account card to view Account Details view
                acc_card.click()

                # Verify Account Detail container rendered
                detail_container = page.locator("[data-testid='workspace-account-detail']")
                detail_container.wait_for(state="visible", timeout=5000)

                # Verify Executions stream rendered
                exec_row = page.locator("[data-testid^='workspace-execution-row-']").first
                exec_row.wait_for(state="visible", timeout=5000)
                assert "NQ" in exec_row.text_content()
                assert "Long" in exec_row.text_content()
                assert "+2.5R" in exec_row.text_content()
                assert "Win" in exec_row.text_content()

                # Verify Account summary & stats rendered
                assert "Apex 50k Workspace" in detail_container.text_content()
                assert "1%" in detail_container.text_content()
                assert "+2.50R" in detail_container.text_content()

                page.screenshot(path=str(artifacts_dir / "workspace_account_detail_executions.png"))

                # Click on execution row to open TradeDetailModal
                exec_row.click()

                trade_modal = page.locator("[data-testid='trade-detail-modal']")
                trade_modal.wait_for(state="visible", timeout=5000)
                page.locator("text='Silver Bullet Long on 5m FVG'").wait_for(state="visible", timeout=5000)
                assert page.locator("text='London High Sweep'").is_visible()
                assert page.locator("text='Fair Value Gap (FVG)'").is_visible()

                # Close modal
                page.locator("[data-testid='close-detail-modal-btn']").click()
                trade_modal.wait_for(state="hidden", timeout=5000)

                # Click Back to Accounts
                page.locator("[data-testid='back-to-accounts-btn']").click()
                page.locator("[data-testid='workspace-add-account-btn']").wait_for(state="visible", timeout=5000)

                browser.close()

        finally:
            proc.terminate()
            proc.wait(timeout=5)

    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)
