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

def test_w4_playbook_examples_e2e():
    """
    Playwright E2E verification of W4: Strategy Playbook Examples:
    1. Trade Editor: Select Strategy -> Playbook toggle appears.
    2. Toggle Playbook -> Select 'reference_setup' and enter note -> Save trade.
    3. Trade Detail Modal: Displays Playbook badge and Playbook note.
    4. Workspace -> Strategies: Click 'Приклади угод (Playbook)' on the strategy card.
    5. Playbook Examples Modal: Verify trade is listed with category badge, date, instrument, note.
    6. Filter examples by type ('reference_setup', 'learning_mistake', etc.).
    7. Remove from playbook via button -> Trade is unlinked from playbook without being deleted.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="w4_e2e_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "w4_test.db"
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

        port = 8891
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

            # Seed Strategy and Account via API
            strat_res = httpx.post(f"{base_url}/api/v1/catalogs/strategies", json={
                "name": "ICT Silver Bullet",
                "description": "High probability FVG during London & NY sessions",
                "target_markets": "Forex, Indices",
                "target_sessions": "London, New York AM",
                "timeframes": "15m, 5m, 1m",
                "rules_notes": "1. Liquidity sweep\n2. FVG formation with MSS\n3. Entry on FVG tap\n4. Target opposing liquidity",
                "is_active": True
            })
            assert strat_res.status_code == 201
            strat_id = strat_res.json()["id"]

            acc_res = httpx.post(f"{base_url}/api/v1/accounts", json={
                "name": "FTMO 100k Challenge",
                "provider": "FTMO",
                "account_type": "Prop Challenge",
                "currency": "USD",
                "default_risk_pct": 1.0
            })
            assert acc_res.status_code == 201

            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page(viewport={"width": 1400, "height": 900})

                # Step 1: Open Trade Editor and create a Playbook Trade
                page.goto(base_url)
                page.wait_for_load_state("networkidle")

                # Switch to Editor tab
                page.click('[data-testid="editor-tab-btn"]')
                page.wait_for_selector('[data-testid="idea-instrument-input"]')

                # Fill instrument
                page.fill('[data-testid="idea-instrument-input"]', "EURUSD")

                # Select Strategy
                page.select_option('[data-testid="strategy-select"]', str(strat_id))
                page.wait_for_selector('[data-testid="playbook-example-toggle"]')

                # Check Playbook Example toggle
                page.check('[data-testid="playbook-example-toggle"]')
                page.wait_for_selector('[data-testid="playbook-type-select"]')

                # Fill Playbook Notes
                page.fill('[data-testid="playbook-notes-input"]', "Textbook London Open Silver Bullet setup with clean MSS")

                # Take screenshot of Trade Editor with Playbook configured
                page.screenshot(path=str(artifacts_dir / "w4_trade_editor_playbook_toggle.png"))

                # Save Trade
                page.click('[data-testid="save-trade-btn"]')
                page.wait_for_selector('text=успішно збережено', timeout=6000)

                # Step 2: Navigate to Journal and inspect Trade Detail Modal
                page.click('[data-testid="journal-tab-btn"]')
                page.wait_for_selector('[data-testid^="journal-idea-row-"]')

                # Click View Details on the first row
                page.click('[data-testid^="view-details-btn-"]')
                page.wait_for_selector('[data-testid="trade-detail-modal"]')

                # Verify Playbook badge is visible
                playbook_badge = page.wait_for_selector('[data-testid="playbook-badge"]')
                assert playbook_badge is not None
                assert "Playbook: Еталон" in playbook_badge.inner_text()

                # Verify Playbook notes are displayed
                assert page.is_visible('text="Textbook London Open Silver Bullet setup with clean MSS"')

                # Screenshot of Trade Detail Modal with Playbook badge
                page.screenshot(path=str(artifacts_dir / "w4_trade_detail_playbook_badge.png"))

                # Close modal
                page.click('[data-testid="close-detail-modal-btn"]')

                # Step 3: Navigate to Workspace -> Strategies
                page.click('[data-testid="workspace-tab-btn"]')
                page.wait_for_selector('[data-testid="workspace-subtab-strategies"]')
                card = page.locator(f'[data-testid="strategy-card-{strat_id}"]')
                card.wait_for(state="visible", timeout=10000)

                # Strategy card must have Playbook button
                open_pb_btn = card.locator('[data-testid^="open-playbook-btn-"]')
                open_pb_btn.wait_for(state="visible", timeout=10000)
                page.wait_for_timeout(400)
                open_pb_btn.dispatch_event('click')

                # Playbook Examples Modal must open
                page.wait_for_selector('[data-testid="playbook-examples-modal"]', timeout=10000)
                assert page.is_visible(f'text="Playbook Приклади: ICT Silver Bullet"')

                # Verify the trade is listed in the Playbook modal
                pb_item = page.wait_for_selector('[data-testid^="playbook-item-"]')
                assert pb_item is not None
                assert "EURUSD" in pb_item.inner_text()
                assert "Еталонний сетап" in pb_item.inner_text()
                assert "Textbook London Open Silver Bullet setup with clean MSS" in pb_item.inner_text()

                # Screenshot of Playbook Examples Modal
                page.screenshot(path=str(artifacts_dir / "w4_workspace_strategy_playbook_modal.png"))

                # Step 4: Test Playbook Type Filter buttons
                # Filter by learning_mistake (should show empty message)
                page.click('[data-testid="playbook-filter-learning_mistake"]')
                page.wait_for_selector('text=У цій стратегії немає збережених прикладів')

                # Filter back to reference_setup (trade reappears)
                page.click('[data-testid="playbook-filter-reference_setup"]')
                page.wait_for_selector('[data-testid^="playbook-item-"]')

                # Step 5: Test removing from Playbook
                remove_btn = page.wait_for_selector('[data-testid^="remove-playbook-idea-"]')
                assert remove_btn is not None
                remove_btn.click()

                # After removal, modal should show empty state
                page.wait_for_selector('text=У цій стратегії немає збережених прикладів', timeout=6000)

                # Close Playbook Modal
                page.click('[data-testid="close-playbook-modal-btn"]')

                # Step 6: Go back to Journal to verify trade still exists!
                page.click('[data-testid="journal-tab-btn"]')
                page.wait_for_selector('[data-testid^="journal-idea-row-"]')
                assert page.is_visible('text="EURUSD"')

                browser.close()

        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except Exception:
                proc.kill()

    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)
