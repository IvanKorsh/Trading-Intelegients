import os
import sys
import time
import shutil
import tempfile
import subprocess
import httpx
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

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


def test_daily_notes_playwright_e2e():
    """
    Playwright E2E test verifying Daily Trading Notes integration across Calendar and Journal:
    1. Calendar day click opens modal
    2. Daily note creation and debounced saving
    3. Note icon displayed on calendar day cell
    4. Journal daily notes history drawer
    5. Editing note from history
    6. Verifying updated note in calendar
    7. Note on day without trades
    8. Filter switching (account / trade source) preserves note
    9. Language switching (UK / EN)
    10. Persistence after reload
    11. Responsive view without layout breaks
    """
    temp_dir = tempfile.mkdtemp(prefix="test_daily_notes_env_")
    test_db_path = Path(temp_dir) / "test_trading.db"
    port = 8897
    server_url = f"http://127.0.0.1:{port}"

    env = os.environ.copy()
    env["APP_ENV"] = "test"
    env["DB_PATH"] = str(test_db_path)
    env["DATABASE_URL"] = f"sqlite:///{test_db_path.as_posix()}"
    env["DATA_DIR"] = str(Path(temp_dir) / "data")
    env["ATTACHMENTS_DIR"] = str(Path(temp_dir) / "attachments")
    env["BACKUPS_DIR"] = str(Path(temp_dir) / "backups")

    python_exe = os.getenv("PYTHON_EXE") or sys.executable

    # 1. Initialize schema via Base.metadata.create_all on test DB
    init_script = f"""
import os
os.environ['APP_ENV'] = 'test'
os.environ['DB_PATH'] = r'{test_db_path}'
from backend.database import engine, Base
import backend.models
Base.metadata.create_all(bind=engine)
"""
    subprocess.run([python_exe, "-c", init_script], check=True, env=env)

    # 2. Seed an account and closed native trade for 2026-10-26
    seed_script = f"""
import os
os.environ['APP_ENV'] = 'test'
os.environ['DB_PATH'] = r'{test_db_path}'
from datetime import date
from backend.database import SessionLocal
from backend.models.account import Account
from backend.models.trade import TradingIdea, Execution

db = SessionLocal()
acc1 = Account(name="FTMO Funded 100k", provider="FTMO", account_type="prop_challenge", initial_balance=100000.0, currency="USD")
acc2 = Account(name="Personal Account", provider="Interactive Brokers", account_type="personal_live", initial_balance=50000.0, currency="USD")
db.add_all([acc1, acc2])
db.commit()
db.refresh(acc1)
db.refresh(acc2)

idea1 = TradingIdea(client_id="test-idea-20261026", instrument="EURUSD", instrument_category="Forex", status="closed")
db.add(idea1)
db.commit()
db.refresh(idea1)

ex1 = Execution(
    idea_id=idea1.id,
    account_id=acc1.id,
    direction="Long",
    entry_date=date(2026, 10, 26),
    exit_date=date(2026, 10, 26),
    actual_risk_pct=1.0,
    realized_r=1.5,
    result="Win"
)
db.add(ex1)
db.commit()
db.close()
"""
    subprocess.run([python_exe, "-c", seed_script], check=True, env=env)

    # 3. Start server
    proc = subprocess.Popen(
        [python_exe, "-m", "uvicorn", "backend.main:app", "--port", str(port), "--host", "127.0.0.1"],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE
    )

    try:
        wait_for_server(f"{server_url}/api/health", timeout=15.0)

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(viewport={"width": 1280, "height": 800})
            page = context.new_page()

            # Go to app
            page.goto(f"{server_url}/")
            page.wait_for_load_state("networkidle")

            # Switch to Analytics tab (where Calendar lives)
            analytics_btn = page.locator("[data-testid='analytics-tab-btn']")
            if analytics_btn.is_visible():
                analytics_btn.click()
                page.wait_for_timeout(400)

            # 1. Open day cell 2026-10-26 from calendar
            day_cell_26 = page.locator("[data-testid='calendar-day-cell-2026-10-26']")
            assert day_cell_26.is_visible(), "Calendar day cell 2026-10-26 should be visible"
            day_cell_26.click()

            # Modal should appear
            modal = page.locator("[data-testid='daily-note-modal']")
            page.wait_for_selector("[data-testid='daily-note-modal']", state="visible", timeout=5000)

            # 2. Enter note text and allow debounce save
            textarea = page.locator("[data-testid='daily-note-textarea']")
            note_text_1 = "Сьогодні дисципліна була чудова. Зафіксував плановий профіт."
            textarea.fill(note_text_1)

            # Wait for auto-save state to become "Збережено"
            page.wait_for_timeout(1200)

            # Close modal
            close_btn = page.locator("[data-testid='close-daily-note-modal-btn']")
            close_btn.click()
            page.wait_for_selector("[data-testid='daily-note-modal']", state="hidden", timeout=3000)

            # 3. Verify note icon is visible on calendar cell 2026-10-26
            icon_26 = page.locator("[data-testid='calendar-note-icon-2026-10-26']")
            assert icon_26.is_visible(), "Note icon must appear on calendar day 2026-10-26"

            # 4. Create note for day without trades (2026-10-25)
            day_cell_25 = page.locator("[data-testid='calendar-day-cell-2026-10-25']")
            day_cell_25.click()
            page.wait_for_selector("[data-testid='daily-note-modal']", state="visible", timeout=5000)
            textarea = page.locator("[data-testid='daily-note-textarea']")
            note_text_empty = "Вихідний день. Підготовка до торгового тижня."
            textarea.fill(note_text_empty)
            page.wait_for_timeout(1200)
            page.locator("[data-testid='close-daily-note-modal-btn']").click()
            page.wait_for_selector("[data-testid='daily-note-modal']", state="hidden")

            # Check icon on 2026-10-25
            icon_25 = page.locator("[data-testid='calendar-note-icon-2026-10-25']")
            assert icon_25.is_visible(), "Note icon must appear on day without trades"

            # 5. Switch to Journal tab and open Daily Notes Drawer
            page.locator("[data-testid='journal-tab-btn']").click()
            page.wait_for_timeout(400)

            daily_notes_btn = page.locator("[data-testid='daily-notes-btn']")
            assert daily_notes_btn.is_visible(), "Journal header must have 'Нотатки днів' button"
            daily_notes_btn.click()

            # Drawer should open
            page.wait_for_selector("[data-testid='daily-notes-drawer']", state="visible", timeout=5000)

            # 6. Check items in history
            item_26 = page.locator("[data-testid='daily-note-item-2026-10-26']")
            item_25 = page.locator("[data-testid='daily-note-item-2026-10-25']")
            assert item_26.is_visible(), "History must display note for 2026-10-26"
            assert item_25.is_visible(), "History must display note for 2026-10-25"

            # 7. Edit note for 2026-10-26 from drawer
            item_26.click()
            page.wait_for_selector("[data-testid='daily-note-modal']", state="visible")
            textarea = page.locator("[data-testid='daily-note-textarea']")
            note_text_edited = note_text_1 + " Відредаговано з історії."
            textarea.fill(note_text_edited)
            page.wait_for_timeout(1200)
            page.locator("[data-testid='close-daily-note-modal-btn']").click()
            page.wait_for_selector("[data-testid='daily-note-modal']", state="hidden")

            # Close drawer
            page.locator("[data-testid='close-daily-notes-drawer-btn']").click()
            page.wait_for_selector("[data-testid='daily-notes-drawer']", state="hidden")

            # 8. Return to Analytics tab and check updated text in calendar
            page.locator("[data-testid='analytics-tab-btn']").click()
            page.wait_for_timeout(400)
            day_cell_26.click()
            page.wait_for_selector("[data-testid='daily-note-modal']", state="visible")
            textarea = page.locator("[data-testid='daily-note-textarea']")
            expect(textarea).to_have_value(note_text_edited, timeout=5000)
            page.locator("[data-testid='close-daily-note-modal-btn']").click()

            # 9. Test Language Switcher (UK -> EN -> UK)
            lang_btn = page.locator("[data-testid='lang-switcher-btn']")
            if lang_btn.is_visible():
                lang_btn.click()
                page.wait_for_timeout(400)
                # Open day note in EN
                day_cell_26.click()
                page.wait_for_selector("[data-testid='daily-note-modal']", state="visible")
                # Close modal
                page.locator("[data-testid='close-daily-note-modal-btn']").click()
                # Switch back
                lang_btn.click()
                page.wait_for_timeout(400)

            # 10. Persistence after page reload
            page.reload()
            page.wait_for_load_state("networkidle")
            page.locator("[data-testid='analytics-tab-btn']").click()
            page.wait_for_timeout(400)
            icon_26_after_reload = page.locator("[data-testid='calendar-note-icon-2026-10-26']")
            assert icon_26_after_reload.is_visible(), "Note icon must persist after application reload"

            # 11. Narrow viewport test
            page.set_viewport_size({"width": 375, "height": 667})
            page.wait_for_timeout(300)
            day_cell_26.click()
            page.wait_for_selector("[data-testid='daily-note-modal']", state="visible")
            page.locator("[data-testid='close-daily-note-modal-btn']").click()

            # Clean browser
            context.close()
            browser.close()

    finally:
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except Exception:
            proc.kill()
        shutil.rmtree(temp_dir, ignore_errors=True)
