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


def test_post_exit_and_analytics_layout_e2e():
    temp_dir = tempfile.mkdtemp(prefix="test_post_exit_env_")
    test_db_path = Path(temp_dir) / "test_trading.db"
    port = 8899
    server_url = f"http://127.0.0.1:{port}"

    env = os.environ.copy()
    env["APP_ENV"] = "test"
    env["DB_PATH"] = str(test_db_path)
    env["DATABASE_URL"] = f"sqlite:///{test_db_path.as_posix()}"
    env["DATA_DIR"] = str(Path(temp_dir) / "data")
    env["ATTACHMENTS_DIR"] = str(Path(temp_dir) / "attachments")
    env["BACKUPS_DIR"] = str(Path(temp_dir) / "backups")

    python_exe = os.getenv("PYTHON_EXE") or sys.executable

    init_script = f"""
import os
os.environ['APP_ENV'] = 'test'
os.environ['DB_PATH'] = r'{test_db_path}'
from datetime import date
from backend.database import engine, Base, SessionLocal
import backend.models
from backend.models.account import Account
from backend.models.trade import TradingIdea, Execution

Base.metadata.create_all(bind=engine)
db = SessionLocal()

acc = Account(name="Test FTMO Account", provider="FTMO", account_type="prop_challenge", initial_balance=100000.0, currency="USD")
db.add(acc)
db.commit()
db.refresh(acc)

# BTCUSDT execution with exit time
idea1 = TradingIdea(client_id="btc-test-01", instrument="BTCUSDT", instrument_category="Crypto", status="closed")
db.add(idea1)
db.commit()
db.refresh(idea1)

ex1 = Execution(
    idea_id=idea1.id,
    account_id=acc.id,
    direction="Long",
    entry_date=date(2026, 10, 20),
    entry_time="10:00",
    exit_date=date(2026, 10, 20),
    exit_time="11:30",
    actual_risk_pct=1.0,
    realized_r=0.0,
    result="BE",
    exit_reason="Break-even Stop"
)
# BTCUSDT execution WITHOUT exit time
ex2 = Execution(
    idea_id=idea1.id,
    account_id=acc.id,
    direction="Short",
    entry_date=date(2026, 10, 21),
    entry_time="14:00",
    exit_date=date(2026, 10, 21),
    exit_time=None,
    actual_risk_pct=0.5,
    realized_r=-0.5,
    result="Lose",
    exit_reason="Stop Loss"
)
db.add_all([ex1, ex2])
db.commit()
db.close()
"""
    subprocess.run([python_exe, "-c", init_script], check=True, env=env)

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
            context = browser.new_context(viewport={"width": 1280, "height": 850})
            page = context.new_page()

            # 1. PART 1: Analytics Layout Verification
            page.goto(f"{server_url}/")
            page.wait_for_load_state("networkidle")

            # Check navigation tabs exist and appear before the filter bar
            overview_btn = page.locator("button:has-text('Огляд'), button:has-text('Overview')").first
            assert overview_btn.is_visible(), "Analytics navigation tab should be visible"

            # Check that filters bar is below the navigation bar
            filter_bar = page.locator("[data-testid='trade-source-filter']").first
            assert filter_bar.is_visible(), "Trade source filter must be visible"

            # Check bounding boxes: navigation tabs Y coordinate must be less than filter bar Y coordinate
            nav_box = overview_btn.bounding_box()
            filter_box = filter_bar.bounding_box()
            assert nav_box["y"] < filter_box["y"], "Navigation tabs must be placed ABOVE the filter bar"

            # Switch to 'Performance' sub-view and verify filter value is retained
            perf_tab = page.locator("button:has-text('Продуктивність'), button:has-text('Performance')").first
            if perf_tab.is_visible():
                perf_tab.click()
                page.wait_for_timeout(300)
                # Verify filter remains visible and intact
                assert filter_bar.is_visible()

            # 2. PART 2: Review View & Post-Exit Intelligence
            review_tab_btn = page.locator("[data-testid='review-tab-btn']")
            assert review_tab_btn.is_visible(), "Review tab button must exist in main navigation"
            review_tab_btn.click()
            page.wait_for_timeout(400)

            # Sub-tab: Post-Exit Intelligence
            post_exit_subtab = page.locator("[data-testid='subtab-post-exit-btn']")
            assert post_exit_subtab.is_visible(), "Post-Exit Intelligence subtab must exist in Review"
            post_exit_subtab.click()
            page.wait_for_timeout(400)

            # Check candidate cards
            card_1 = page.locator(f"[data-testid='post-exit-card-1']")
            card_2 = page.locator(f"[data-testid='post-exit-card-2']")
            assert card_1.is_visible(), "BTC execution #1 must be listed in Post-Exit candidates"
            assert card_2.is_visible(), "BTC execution #2 must be listed in Post-Exit candidates"

            # Card 2 has no exit time -> must display 'Недостатньо даних'
            assert "немає часу" in card_2.inner_text().lower() or "недостатньо" in card_2.inner_text().lower()

            # 3. Interactive Demo Test
            demo_btn = page.locator("[data-testid='post-exit-demo-btn']")
            assert demo_btn.is_visible(), "Interactive Demo button must exist"
            demo_btn.click()

            # Modal should appear
            modal = page.locator("[data-testid='post-exit-chart-modal']")
            page.wait_for_selector("[data-testid='post-exit-chart-modal']", state="visible", timeout=6000)

            # Verify Lightweight Charts canvas is rendered
            canvas = modal.locator("canvas").first
            assert canvas.is_visible(), "TradingView Lightweight Charts canvas must be rendered inside modal"

            # Verify MFE and summary callout
            assert "MFE" in modal.inner_text()
            assert "Binance Spot" in modal.inner_text()

            # Close modal
            close_btn = page.locator("[data-testid='close-post-exit-modal-btn']")
            close_btn.click()
            page.wait_for_selector("[data-testid='post-exit-chart-modal']", state="hidden", timeout=3000)

            context.close()
            browser.close()

    finally:
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except Exception:
            proc.kill()
        shutil.rmtree(temp_dir, ignore_errors=True)
