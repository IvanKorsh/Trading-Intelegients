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
    print("Starting uvicorn server on port 8007...")
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "8007"],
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

            # 1. Test Sandbox with EURUSD 1h
            print("Navigating to Sandbox with EURUSD...")
            await page.goto("http://127.0.0.1:8007/#/sandbox/chart", wait_until="networkidle")
            await page.wait_for_timeout(2000)

            # Click EURUSD quick button
            eurusd_btn = page.locator("button:has-text('EURUSD')").first
            if await eurusd_btn.is_visible():
                await eurusd_btn.click()
                await page.wait_for_timeout(1000)

            # Select 1H timeframe
            tf_1h = page.locator("button:has-text('1H')").first
            if await tf_1h.is_visible():
                await tf_1h.click()
                await page.wait_for_timeout(1000)

            # Click "Завантажити" button
            load_btn = page.locator("button:has-text('Завантажити')").first
            await load_btn.click()
            await page.wait_for_timeout(3000)

            screenshot_sandbox = ARTIFACTS_DIR / "verified_sandbox_eurusd_tradingview.png"
            await page.screenshot(path=str(screenshot_sandbox))
            print(f"Saved sandbox screenshot: {screenshot_sandbox}")

            # 2. Test Trade Editor with Trade #116 (EURUSD)
            print("Navigating to Journal to edit Trade #116 (EURUSD)...")
            await page.goto("http://127.0.0.1:8007/", wait_until="networkidle")
            await page.wait_for_timeout(1500)

            journal_btn = page.locator("[data-testid='journal-tab-btn']").first
            await journal_btn.click()
            await page.wait_for_timeout(2000)

            edit_btn = page.locator("[data-testid='edit-trade-btn-116']").first
            await edit_btn.wait_for(state="visible", timeout=10000)
            await edit_btn.click()
            await page.wait_for_timeout(2500)

            # Open mini-chart
            toggle_chart_btn = page.locator("[data-testid='toggle-mini-chart-0']").first
            await toggle_chart_btn.wait_for(state="visible", timeout=10000)
            await toggle_chart_btn.scroll_into_view_if_needed()
            await page.wait_for_timeout(600)
            await toggle_chart_btn.click()
            await page.wait_for_timeout(3000)

            # Select 1H in mini-chart to compare with user's 1h screenshot
            mini_1h_btn = page.locator("[data-testid='execution-mini-chart'] button:has-text('1H')").first
            if await mini_1h_btn.is_visible():
                await mini_1h_btn.click()
                await page.wait_for_timeout(2500)

            screenshot_editor = ARTIFACTS_DIR / "verified_editor_eurusd_tradingview.png"
            await page.screenshot(path=str(screenshot_editor))
            print(f"Saved editor mini chart screenshot: {screenshot_editor}")

            await browser.close()
    finally:
        print("Terminating server...")
        proc.terminate()
        proc.wait(timeout=5)

if __name__ == "__main__":
    asyncio.run(run_verification())
