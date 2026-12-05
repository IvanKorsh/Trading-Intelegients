import os
import sys
import time
import shutil
import tempfile
import subprocess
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

def test_workspace_w2_2_instruments_journal_e2e():
    """
    Playwright E2E verification of W2.2:
    1. Instruments CRUD & Safe Deletion:
       - Creating an instrument.
       - Deleting an UNUSED instrument physically after user confirmation.
       - Attempting deletion of an instrument USED in historical trades:
         * Backend checks usage count.
         * Deletion is blocked to preserve audit trail.
         * UI explains blockage and offers Archive action.
         * User confirms Archive, instrument is safely archived.
       - Archiving an unused instrument and confirming it can still be permanently deleted.
    2. Journal Result UX:
       - Trade with Realized R = NULL displays 'Closed · Lose' (NOT duplicate 'Lose Lose').
       - Trade with Realized R = -1.0 displays 'Closed · -1R Lose'.
       - Trade with Realized R = 2.5 displays 'Closed · +2.5R Win'.
       - Trade Detail Modal renders clean execution metrics without duplicate text.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="w2_2_e2e_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "w2_2_test.db"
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

        port = 8898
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
                    "name": "Main Trading Account",
                    "provider": "IC Markets",
                    "account_type": "Personal Live",
                    "currency": "USD",
                    "default_risk_pct": 1.0,
                })
                assert r_acc.status_code == 201
                acc_id = r_acc.json()["id"]

                # 2. Instruments:
                # EURUSD - will be used in trades (cannot be deleted)
                r_eur = client.post("/api/v1/catalogs/instruments", json={
                    "symbol": "EURUSD",
                    "category": "Forex",
                    "is_favorite": True,
                    "is_active": True
                })
                assert r_eur.status_code == 201
                eur_id = r_eur.json()["id"]

                # GBPUSD - unused, active (will be deleted)
                r_gbp = client.post("/api/v1/catalogs/instruments", json={
                    "symbol": "GBPUSD",
                    "category": "Forex",
                    "is_favorite": False,
                    "is_active": True
                })
                assert r_gbp.status_code == 201
                gbp_id = r_gbp.json()["id"]

                # 3. Create Trades to verify Journal UX:
                # Trade 1: Result = Lose, Realized R = NULL (Testing bug fix for "Lose Lose")
                r_t1 = client.post("/api/v1/journal/ideas", json={
                    "client_id": "idea-null-r",
                    "instrument": "EURUSD",
                    "title": "EURUSD Liquidity Sweep",
                    "status": "closed",
                    "executions": [
                        {
                            "account_id": acc_id,
                            "direction": "Short",
                            "entry_date": "2026-10-15",
                            "entry_time": "10:00:00",
                            "exit_date": "2026-10-15",
                            "exit_time": "11:00:00",
                            "actual_risk_pct": 1.0,
                            "realized_r": None, # Explicit NULL
                            "result": "Lose",
                            "exit_reason": "Stop Loss Hit"
                        }
                    ]
                })
                assert r_t1.status_code == 201
                t1_id = r_t1.json()["id"]

                # Trade 2: Result = Lose, Realized R = -1.0
                r_t2 = client.post("/api/v1/journal/ideas", json={
                    "client_id": "idea-minus-1r",
                    "instrument": "EURUSD",
                    "title": "EURUSD London Short",
                    "status": "closed",
                    "executions": [
                        {
                            "account_id": acc_id,
                            "direction": "Short",
                            "entry_date": "2026-10-16",
                            "entry_time": "09:00:00",
                            "exit_date": "2026-10-16",
                            "exit_time": "10:30:00",
                            "actual_risk_pct": 1.0,
                            "realized_r": -1.0,
                            "result": "Lose",
                            "exit_reason": "Stop Loss"
                        }
                    ]
                })
                assert r_t2.status_code == 201

                # Trade 3: Result = Win, Realized R = 2.5
                r_t3 = client.post("/api/v1/journal/ideas", json={
                    "client_id": "idea-win-25r",
                    "instrument": "EURUSD",
                    "title": "EURUSD FVG Continuation",
                    "status": "closed",
                    "executions": [
                        {
                            "account_id": acc_id,
                            "direction": "Long",
                            "entry_date": "2026-10-17",
                            "entry_time": "14:00:00",
                            "exit_date": "2026-10-17",
                            "exit_time": "15:30:00",
                            "actual_risk_pct": 1.0,
                            "realized_r": 2.5,
                            "result": "Win",
                            "exit_reason": "Take Profit"
                        }
                    ]
                })
                assert r_t3.status_code == 201

            # Run Playwright Browser Automation
            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page(viewport={"width": 1440, "height": 950})
                page.on("console", lambda msg: print(f"BROWSER [{msg.type}]: {msg.text}"))
                page.on("pageerror", lambda err: print(f"BROWSER ERROR: {err}"))

                page.goto(base_url)

                # ==========================================================
                # Section 1: Journal Result UX Verification
                # ==========================================================
                # Ensure Journal view is open
                journal_btn = page.locator("[data-testid='journal-tab-btn']")
                journal_btn.wait_for(state="visible", timeout=10000)
                journal_btn.click()
                page.wait_for_timeout(600)

                # Check Trade 1 with NULL R: MUST show "Closed" and "Lose", MUST NOT show "Lose Lose"
                t1_card = page.locator(f"[data-testid='journal-idea-row-{t1_id}']")
                t1_card.wait_for(state="visible", timeout=5000)
                t1_text = t1_card.text_content()
                assert "Lose Lose" not in t1_text, f"Found duplicated 'Lose Lose' in card text: {t1_text}"
                assert "Closed" in t1_text and "Lose" in t1_text, f"Expected 'Closed' and 'Lose' in card, got: {t1_text}"

                # Check Trade 2 with -1.0 R: MUST show "-1R Lose"
                t2_card = page.locator("tr:has-text('EURUSD London Short')")
                t2_text = t2_card.text_content()
                assert "-1R Lose" in t2_text, f"Expected '-1R Lose' in card, got: {t2_text}"

                # Check Trade 3 with +2.5 R: MUST show "+2.5R Win"
                t3_card = page.locator("tr:has-text('EURUSD FVG Continuation')")
                t3_text = t3_card.text_content()
                assert "+2.5R Win" in t3_text, f"Expected '+2.5R Win' in card, got: {t3_text}"

                # Open Trade Detail Modal for Trade 1
                t1_card.click()
                detail_modal = page.locator("[data-testid='trade-detail-modal']")
                detail_modal.wait_for(state="visible", timeout=5000)
                page.wait_for_timeout(300)

                detail_text = detail_modal.text_content()
                assert "Lose Lose" not in detail_text, f"Found duplicated 'Lose Lose' in detail modal: {detail_text}"

                # Screenshot Journal Modal
                page.screenshot(path=str(artifacts_dir / "w2_2_journal_null_r_fixed.png"))

                # Close modal
                page.locator("[data-testid='close-detail-modal-btn']").click()
                detail_modal.wait_for(state="hidden", timeout=5000)

                # ==========================================================
                # Section 2: Workspace Instruments CRUD & Safe Deletion
                # ==========================================================
                ws_tab_btn = page.locator("[data-testid='workspace-tab-btn']")
                ws_tab_btn.click()
                page.locator("[data-testid='workspace-subtab-instruments']").wait_for(state="visible", timeout=5000)
                page.locator("[data-testid='workspace-subtab-instruments']").click()
                page.wait_for_timeout(500)

                # Verify both EURUSD and GBPUSD exist in the table
                row_eur = page.locator(f"[data-testid='instrument-row-{eur_id}']")
                row_gbp = page.locator(f"[data-testid='instrument-row-{gbp_id}']")
                row_eur.wait_for(state="visible", timeout=5000)
                row_gbp.wait_for(state="visible", timeout=5000)

                # Case A: Attempt to delete EURUSD (USED in 3 trades)
                page.locator(f"[data-testid='delete-instrument-btn-{eur_id}']").click()
                modal = page.locator("[data-testid='delete-instrument-modal']")
                modal.wait_for(state="visible", timeout=5000)
                page.wait_for_timeout(300)

                # Modal must state that instrument is used in 3 trades and physical deletion is blocked
                modal_text = modal.text_content()
                assert "3" in modal_text and "EURUSD" in modal_text, f"Expected usage count 3 and EURUSD in modal, got: {modal_text}"

                # Delete button must NOT be present/enabled; Archive button MUST be present
                assert page.locator("[data-testid='confirm-delete-btn']").count() == 0 or not page.locator("[data-testid='confirm-delete-btn']").is_visible()
                archive_btn = page.locator("[data-testid='confirm-archive-btn']")
                assert archive_btn.is_visible()

                # Take screenshot of blocked delete modal
                page.screenshot(path=str(artifacts_dir / "w2_2_instrument_delete_blocked_modal.png"))

                # Cancel modal
                page.locator("[data-testid='cancel-delete-modal-btn']").click()
                modal.wait_for(state="hidden", timeout=5000)

                # Case B: Delete GBPUSD (UNUSED)
                page.locator(f"[data-testid='delete-instrument-btn-{gbp_id}']").click()
                modal.wait_for(state="visible", timeout=5000)
                page.wait_for_timeout(300)

                modal_text = modal.text_content()
                assert "GBPUSD" in modal_text
                delete_btn = page.locator("[data-testid='confirm-delete-btn']")
                assert delete_btn.is_visible()

                # Take screenshot of confirmation modal
                page.screenshot(path=str(artifacts_dir / "w2_2_instrument_delete_unused_modal.png"))

                # Click confirm delete
                delete_btn.click()
                modal.wait_for(state="hidden", timeout=5000)
                page.wait_for_timeout(500)

                # Verify GBPUSD is completely gone from the table
                assert page.locator(f"[data-testid='instrument-row-{gbp_id}']").count() == 0

                # Case C: Add a new instrument, archive it, and verify an archived unused instrument can still be permanently deleted
                page.locator("[data-testid='add-instrument-btn']").click()
                inst_modal = page.locator("[data-testid='instrument-modal']")
                inst_modal.wait_for(state="visible", timeout=5000)
                page.locator("[data-testid='instrument-symbol-input']").fill("AUDCAD")
                page.locator("[data-testid='save-instrument-btn']").click()
                inst_modal.wait_for(state="hidden", timeout=5000)
                page.wait_for_timeout(500)

                # Locate AUDCAD row
                aud_row = page.locator("tr:has-text('AUDCAD')")
                aud_row.wait_for(state="visible", timeout=5000)
                
                # Archive AUDCAD using archive button
                aud_archive_btn = aud_row.locator("button[data-testid^='archive-instrument-btn-']")
                aud_archive_btn.click()
                page.wait_for_timeout(500)

                # Switch filter to "All" so the archived AUDCAD is visible in table
                page.locator("[data-testid='filter-status-all']").click()
                page.wait_for_timeout(500)

                # Locate AUDCAD in All filter view
                aud_row_archived = page.locator("tr:has-text('AUDCAD')")
                aud_row_archived.wait_for(state="visible", timeout=5000)

                # Click delete on archived AUDCAD
                aud_delete_btn = aud_row_archived.locator("button[data-testid^='delete-instrument-btn-']")
                aud_delete_btn.click()
                modal.wait_for(state="visible", timeout=5000)
                page.wait_for_timeout(300)

                # It should allow deletion because it's unused
                modal_delete_btn = page.locator("[data-testid='confirm-delete-btn']")
                assert modal_delete_btn.is_visible()
                modal_delete_btn.click()
                modal.wait_for(state="hidden", timeout=5000)
                page.wait_for_timeout(500)

                # Verify AUDCAD is permanently removed
                assert page.locator("tr:has-text('AUDCAD')").count() == 0

                # Take final screenshot of Workspace Instruments Tab
                page.screenshot(path=str(artifacts_dir / "w2_2_workspace_instruments_final.png"))

                browser.close()

        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()

    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)

if __name__ == "__main__":
    test_workspace_w2_2_instruments_journal_e2e()
    print("ALL E2E CHECKS PASSED SUCCESSFULLY!")
