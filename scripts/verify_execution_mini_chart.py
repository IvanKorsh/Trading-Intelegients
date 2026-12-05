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
    print("Starting uvicorn server on port 8006...")
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "8006"],
        cwd=str(PROJECT_ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    time.sleep(3)

    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True)
            context = await browser.new_context(viewport={"width": 1440, "height": 1050})
            page = await context.new_page()

            print("Navigating to app on http://127.0.0.1:8006/ ...")
            await page.goto("http://127.0.0.1:8006/", wait_until="networkidle")
            await page.wait_for_timeout(1500)

            # Switch to Midnight Glass UI
            print("Switching to Midnight Glass UI...")
            midnight_btn = page.locator("[data-testid='theme-switcher-midnight']").first
            await midnight_btn.wait_for(state="visible", timeout=10000)
            await midnight_btn.click()
            await page.wait_for_timeout(2000)

            # In Midnight Glass, navigate to Trade Editor
            print("Looking for new trade / editor in Midnight Glass...")
            journal_btn = page.locator("text='Журнал', [data-testid='midnight-nav-journal']").first
            if await journal_btn.is_visible():
                await journal_btn.click()
                await page.wait_for_timeout(1500)

            # Click edit trade button
            edit_btn = page.locator("button:has-text('Редагувати'), [data-testid^='edit-trade-btn-']").first
            if await edit_btn.is_visible():
                await edit_btn.click()
                await page.wait_for_timeout(2500)
            else:
                editor_nav = page.locator("button:has-text('Trade Editor'), [data-testid='midnight-nav-editor']").first
                await editor_nav.click()
                await page.wait_for_timeout(2000)

            # Open mini-chart
            toggle_chart_btn = page.locator("[data-testid='toggle-mini-chart-0']").first
            await toggle_chart_btn.wait_for(state="visible", timeout=10000)
            await toggle_chart_btn.scroll_into_view_if_needed()
            await page.wait_for_timeout(600)

            print("Clicking [ 📈 Графік ] toggle button in Midnight Glass...")
            await toggle_chart_btn.click()
            await page.wait_for_timeout(2500)

            mini_chart = page.locator("[data-testid='execution-mini-chart']").first
            await mini_chart.wait_for(state="visible", timeout=10000)

            # Click 2-hour audit button
            audit_btn = page.locator("[data-testid='run-post-exit-audit-btn']").first
            await audit_btn.wait_for(state="visible", timeout=10000)
            await audit_btn.click()
            await page.wait_for_timeout(2500)

            screenshot_midnight = ARTIFACTS_DIR / "verified_midnight_editor_mini_chart_audit.png"
            await page.screenshot(path=str(screenshot_midnight))
            print(f"Saved midnight mini chart screenshot: {screenshot_midnight}")

            await browser.close()
    finally:
        print("Terminating server...")
        proc.terminate()
        proc.wait(timeout=5)

if __name__ == "__main__":
    asyncio.run(run_verification())
