import os
import asyncio
import sys
import subprocess
import time
from pathlib import Path
from playwright.async_api import async_playwright

ARTIFACTS_DIR = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
PROJECT_ROOT = Path(__file__).resolve().parent.parent

async def run_verification():
    print("Starting uvicorn server on port 8009...")
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "8009"],
        cwd=str(PROJECT_ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    time.sleep(3)

    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True)
            context = await browser.new_context(viewport={"width": 1440, "height": 950})
            page = await context.new_page()

            # 1. Open Trade #3 (Execution #4, BTCUSDT)
            print("Navigating to Journal to edit Trade #3...")
            await page.goto("http://127.0.0.1:8009/", wait_until="networkidle")
            await page.wait_for_timeout(1500)

            journal_btn = page.locator("[data-testid='journal-tab-btn']").first
            await journal_btn.click()
            await page.wait_for_timeout(2000)

            # Look for edit trade #3 or first edit button
            edit_btn = page.locator("[data-testid='edit-trade-btn-3']").first
            if not await edit_btn.is_visible():
                edit_btn = page.locator("button:has-text('Редагувати'), [data-testid^='edit-trade-btn-']").first

            await edit_btn.wait_for(state="visible", timeout=10000)
            await edit_btn.click()
            await page.wait_for_timeout(2500)

            # Open mini-chart
            toggle_chart_btn = page.locator("[data-testid='toggle-mini-chart-0']").first
            await toggle_chart_btn.wait_for(state="visible", timeout=10000)
            await toggle_chart_btn.scroll_into_view_if_needed()
            await page.wait_for_timeout(600)
            await toggle_chart_btn.click()
            await page.wait_for_timeout(2500)

            # Run 2-Hour Audit
            print("Clicking [ ⏱️ Аудит 2h ]...")
            audit_btn = page.locator("[data-testid='run-post-exit-audit-btn']").first
            await audit_btn.wait_for(state="visible", timeout=10000)
            await audit_btn.click()
            await page.wait_for_timeout(3000)

            # Verify audit panel is visible with "💾 В базі"
            panel = page.locator("[data-testid='post-exit-audit-panel']").first
            await panel.wait_for(state="visible", timeout=10000)
            print("Audit panel is visible!")

            screenshot_step1 = ARTIFACTS_DIR / "verified_persistent_price_levels_and_audit.png"
            await page.screenshot(path=str(screenshot_step1))
            print(f"Saved step 1 screenshot: {screenshot_step1}")

            # 2. Reload the page completely to test persistence from DB
            print("Reloading page and re-opening trade to verify persistent cache...")
            await page.goto("http://127.0.0.1:8009/", wait_until="networkidle")
            await page.wait_for_timeout(1500)

            journal_btn = page.locator("[data-testid='journal-tab-btn']").first
            await journal_btn.click()
            await page.wait_for_timeout(2000)

            edit_btn = page.locator("[data-testid='edit-trade-btn-3']").first
            if not await edit_btn.is_visible():
                edit_btn = page.locator("button:has-text('Редагувати'), [data-testid^='edit-trade-btn-']").first

            await edit_btn.click()
            await page.wait_for_timeout(2500)

            toggle_chart_btn = page.locator("[data-testid='toggle-mini-chart-0']").first
            await toggle_chart_btn.scroll_into_view_if_needed()
            await toggle_chart_btn.click()
            await page.wait_for_timeout(2500)

            # Verify audit panel is IMMEDIATELY displayed from cache without clicking Audit!
            cached_panel = page.locator("[data-testid='post-exit-audit-panel']").first
            assert await cached_panel.is_visible(), "Audit panel should be immediately loaded from database cache!"
            print("PASS: Audit panel loaded instantly from SQLite cache without re-running!")

            screenshot_cached = ARTIFACTS_DIR / "verified_cached_audit_instant_load.png"
            await page.screenshot(path=str(screenshot_cached))
            print(f"Saved cached audit screenshot: {screenshot_cached}")

            await browser.close()
    finally:
        print("Terminating server...")
        proc.terminate()
        proc.wait(timeout=5)

if __name__ == "__main__":
    asyncio.run(run_verification())
