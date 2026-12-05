import os
import sys
import time
import shutil
import tempfile
import subprocess
import re
from pathlib import Path
import httpx
from playwright.sync_api import sync_playwright, expect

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

def test_workspace_trade_editor_integration_e2e():
    """
    Playwright E2E verification of W2.1:
    1. Strategy selection in Trade Editor:
       - Active strategy 'Ранкова стратегія' immediately visible and selectable.
       - Synchronization of new strategies from Workspace into Trade Editor.
       - Preserving archived strategy display '[Архів]' in historical trades.
       - Saving strategy_id and factor_ids on trade creation and reopening.
    2. Idea Properties layout:
       - Strategy selector and Setup Factors are always visible directly under Instrument.
       - Quick chips include active favorites and exclude archived instruments.
    3. Archived instrument handling:
       - Inactive instruments (e.g. 'SWEEP, FVG') are NOT offered for new trades.
       - Historical trades with 'SWEEP, FVG' load and display without breaking.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="w2_1_integration_e2e_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "w2_1_test.db"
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
                # 1. Account
                r_acc = client.post("/api/v1/accounts", json={
                    "name": "Prop Challenge 100k",
                    "provider": "FTMO",
                    "account_type": "Prop Challenge",
                    "currency": "USD",
                    "default_risk_pct": 0.5,
                })
                assert r_acc.status_code == 201
                acc_id = r_acc.json()["id"]

                # 2. Strategies: One active ('Ранкова стратегія'), one archived
                r_strat1 = client.post("/api/v1/catalogs/strategies", json={
                    "name": "Ранкова стратегія",
                    "target_markets": "EUR / GBP / DXY",
                    "target_sessions": "London",
                    "timeframes": "HTF: 4H/1h LTF: 5m/15m",
                    "description": "Ранковий сетап на зняття ліквідності азійської сесії.",
                    "is_active": True
                })
                assert r_strat1.status_code == 201
                strat1_id = r_strat1.json()["id"]

                r_strat_archived = client.post("/api/v1/catalogs/strategies", json={
                    "name": "Стара скальпінг стратегія",
                    "description": "Застаріла версія стратегії скальпінгу.",
                    "is_active": False
                })
                assert r_strat_archived.status_code == 201
                strat_archived_id = r_strat_archived.json()["id"]

                # 3. Setup Factors
                r_f1 = client.post("/api/v1/catalogs/factors", json={
                    "name": "Asian High Raid",
                    "category": "Liquidity",
                    "is_active": True
                })
                assert r_f1.status_code == 201
                f1_id = r_f1.json()["id"]

                r_f2 = client.post("/api/v1/catalogs/factors", json={
                    "name": "15m FVG MSS",
                    "category": "Structure",
                    "is_active": True
                })
                assert r_f2.status_code == 201
                f2_id = r_f2.json()["id"]

                # 4. Instruments:
                # - EURUSD: Active, not favorite
                # - NQ: Active, is_favorite = True
                # - SWEEP, FVG: Inactive (archived) artifact
                client.post("/api/v1/catalogs/instruments", json={
                    "symbol": "EURUSD",
                    "category": "Forex",
                    "is_favorite": False,
                    "is_active": True
                })
                client.post("/api/v1/catalogs/instruments", json={
                    "symbol": "NQ",
                    "category": "Indices",
                    "is_favorite": True,
                    "is_active": True
                })
                client.post("/api/v1/catalogs/instruments", json={
                    "symbol": "SWEEP, FVG",
                    "category": "Forex",
                    "is_favorite": False,
                    "is_active": False
                })

                # 5. Historical Trade using the archived strategy & archived instrument
                r_hist = client.post("/api/v1/journal/ideas", json={
                    "client_id": "hist-idea-001",
                    "instrument": "SWEEP, FVG",
                    "title": "Historical test trade",
                    "status": "closed",
                    "strategy_id": strat_archived_id,
                    "factor_ids": [f1_id],
                    "executions": [
                        {
                            "account_id": acc_id,
                            "direction": "Short",
                            "entry_date": "2026-10-10",
                            "entry_time": "08:30:00",
                            "exit_date": "2026-10-10",
                            "exit_time": "09:15:00",
                            "actual_risk_pct": 0.5,
                            "realized_r": 1.5,
                            "result": "Win",
                            "exit_reason": "Take Profit"
                        }
                    ]
                })
                assert r_hist.status_code == 201
                hist_idea_id = r_hist.json()["id"]

            # Run Playwright Browser Automation
            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page(viewport={"width": 1440, "height": 950})
                page.on("console", lambda msg: print(f"BROWSER [{msg.type}]: {msg.text}"))
                page.on("pageerror", lambda err: print(f"BROWSER ERROR: {err}"))


                page.goto(base_url)

                # ==========================================================
                # Step 1: Open Workspace -> Verify Strategy & Favorite Instrument
                # ==========================================================
                ws_tab_btn = page.locator("[data-testid='workspace-tab-btn']")
                ws_tab_btn.wait_for(state="visible", timeout=10000)
                ws_tab_btn.click()

                page.locator("[data-testid='workspace-subtab-strategies']").wait_for(state="visible", timeout=10000)
                
                # Verify 'Ранкова стратегія' card is visible
                strat1_card = page.locator(f"[data-testid='strategy-card-{strat1_id}']")
                strat1_card.wait_for(state="visible", timeout=5000)
                assert "Ранкова стратегія" in strat1_card.text_content()

                # Create another strategy in Workspace UI
                page.locator("[data-testid='add-strategy-btn']").click()
                modal = page.locator("[data-testid='strategy-modal']")
                modal.wait_for(state="visible", timeout=5000)
                page.locator("[data-testid='strategy-name-input']").fill("London Open Breakout")
                page.locator("[data-testid='save-strategy-btn']").click()
                modal.wait_for(state="hidden", timeout=5000)

                # ==========================================================
                # Step 2: Navigate to Trade Editor -> Verify Visible Strategy & Layout
                # ==========================================================
                page.locator("[data-testid='editor-tab-btn']").click()
                page.wait_for_timeout(500)

                # Asset input must be visible
                asset_input = page.locator("[data-testid='idea-instrument-input']")
                asset_input.wait_for(state="visible", timeout=5000)

                # Quick instruments verification:
                # NQ (favorite) MUST be present
                # SWEEP, FVG (archived) MUST NOT be present
                page.locator("button:has-text('NQ')").wait_for(state="visible")
                assert page.locator("button:has-text('SWEEP, FVG')").count() == 0

                # Strategy Selector MUST be directly visible without clicking any toggle!
                strat_select = page.locator("[data-testid='strategy-select']")
                assert strat_select.is_visible(), "Strategy select must be always visible directly under Instrument"

                # Verify options inside strategy select:
                # Should contain 'Ранкова стратегія' and newly created 'London Open Breakout'
                select_text = strat_select.text_content()
                assert "Ранкова стратегія" in select_text, f"'Ранкова стратегія' not found in select: {select_text}"
                assert "London Open Breakout" in select_text, f"'London Open Breakout' not found in select: {select_text}"
                # Archived strategy should NOT be offered for a new trade
                assert "Стара скальпінг стратегія" not in select_text

                # Setup Factors MUST be directly visible without clicking any toggle!
                f1_chip = page.locator("button:has-text('Asian High Raid')")
                assert f1_chip.is_visible(), "Setup factor chip must be visible directly in Idea Properties"

                # ==========================================================
                # Step 3: Configure New Trade with Strategy & Factors
                # ==========================================================
                asset_input.fill("EURUSD")
                strat_select.select_option(label="Ранкова стратегія")
                page.locator("[data-testid='strategy-version-input']").fill("v1.5 Test")

                # Select factor
                f1_chip.click()
                page.wait_for_timeout(200)

                # Configure Execution details
                page.locator("input[placeholder='e.g. 2.5']").first.fill("3.0") # Plan RR
                page.locator("select").nth(2).select_option("Win") # Result
                page.locator("input[placeholder='e.g. 2.5']").nth(1).fill("3.0") # Realized R

                # Take Screenshot 1: Trade Editor with Visible Strategy & Factors
                page.screenshot(path=str(artifacts_dir / "w2_1_trade_editor_strategy_visible.png"))

                # Save Idea
                page.locator("[data-testid='save-trade-btn']").click()
                page.wait_for_timeout(1000)

                # ==========================================================
                # Step 4: Verify in Journal and Reopen in Editor
                # ==========================================================
                # Should redirect to Journal tab
                page.locator("[data-testid='journal-tab-btn']").wait_for(state="visible")

                # Find trade row with EURUSD and click to edit
                eur_row = page.locator("tr:has-text('EURUSD')").first
                eur_row.wait_for(state="visible", timeout=5000)
                assert "Ранкова стратегія" in eur_row.text_content()

                # Click Edit button via direct testid or row
                eur_row.locator("button[title='Редагувати ідею']").click()

                # In Trade Editor: verify values restored with retry
                strat_select = page.locator("[data-testid='strategy-select']")
                expect(strat_select).to_have_value(str(strat1_id), timeout=7000)
                expect(page.locator("[data-testid='strategy-version-input']")).to_have_value("v1.5 Test", timeout=5000)

                # Factor chip should have checkmark / active styling
                active_f1 = page.locator("button:has-text('Asian High Raid')")
                expect(active_f1).to_have_class(re.compile(r"bg-\[#22242a\]"), timeout=5000)

                # Take Screenshot 2: Reopened Trade with Restored Strategy
                page.screenshot(path=str(artifacts_dir / "w2_1_reopened_trade_strategy_preserved.png"))

                # ==========================================================
                # Step 5: Test Historical Trade with Archived Strategy & Instrument
                # ==========================================================
                page.locator("[data-testid='journal-tab-btn']").click()
                page.wait_for_timeout(500)

                # Click edit on the historical trade
                hist_edit_btn = page.locator(f"[data-testid='edit-trade-btn-{hist_idea_id}']")
                hist_edit_btn.wait_for(state="visible", timeout=5000)
                hist_edit_btn.click()
                page.wait_for_timeout(1000)

                page.screenshot(path=str(artifacts_dir / "debug_step5.png"))
                hist_strat_select = page.locator("[data-testid='strategy-select']")
                print("Step 5 HTML of select:", hist_strat_select.inner_html())
                print("Step 5 value of select:", hist_strat_select.input_value())
                print("Step 5 instrument value:", page.locator("[data-testid='idea-instrument-input']").input_value())

                # Assert archived strategy is shown with [Архів]
                expect(hist_strat_select).to_have_value(str(strat_archived_id), timeout=7000)
                assert "Стара скальпінг стратегія [Архів]" in hist_strat_select.text_content()

                # Assert historical instrument 'SWEEP, FVG' is preserved
                expect(page.locator("[data-testid='idea-instrument-input']")).to_have_value("SWEEP, FVG", timeout=5000)

                # Take Screenshot 3: Historical Trade with Archived Strategy
                page.screenshot(path=str(artifacts_dir / "w2_1_historical_trade_archived_strategy.png"))

                browser.close()

        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except Exception:
                proc.kill()

    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)
