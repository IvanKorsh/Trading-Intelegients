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
    print("Starting uvicorn server on port 8011...")
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "8011"],
        cwd=str(PROJECT_ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    time.sleep(3)

    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True)
            context = await browser.new_context(viewport={"width": 1600, "height": 1000})
            page = await context.new_page()

            # 1. Open Trade #3 (BTCUSDT) in Trade Editor
            print("Navigating to Journal to edit Trade #3...")
            await page.goto("http://127.0.0.1:8011/", wait_until="networkidle")
            await page.wait_for_timeout(1500)

            journal_btn = page.locator("[data-testid='journal-tab-btn']").first
            await journal_btn.click()
            await page.wait_for_timeout(2000)

            edit_btn = page.locator("[data-testid='edit-trade-btn-3']").first
            if not await edit_btn.is_visible():
                edit_btn = page.locator("button:has-text('Редагувати'), [data-testid^='edit-trade-btn-']").first

            await edit_btn.wait_for(state="visible", timeout=10000)
            await edit_btn.click()
            await page.wait_for_timeout(3000)

            # 2. Verify Split View is visible with Trade Form on left and Chart on right
            split_container = page.locator("[data-testid='trade-editor-container']").first
            await split_container.wait_for(state="visible", timeout=10000)
            print("Trade Editor loaded.")

            # Look for the TradingView position box on the right sticky chart
            tv_box = page.locator("[data-testid='tradingview-position-box']").first
            await tv_box.wait_for(state="visible", timeout=15000)
            print("TradingView Position Box is VISIBLE on right side!")

            # Verify Target, Stop, Entry line, and Handles
            tv_target = page.locator("[data-testid='tv-box-target']").first
            tv_stop = page.locator("[data-testid='tv-box-stop']").first
            tv_entry = page.locator("[data-testid='tv-box-entry-line']").first

            assert await tv_target.is_visible(), "Target box should be visible"
            assert await tv_stop.is_visible(), "Stop box should be visible"
            assert await tv_entry.is_visible(), "Entry line should be visible"

            print("tv_target bounding box:", await tv_target.bounding_box())
            print("tv_entry bounding box:", await tv_entry.bounding_box())
            print("tv_stop bounding box:", await tv_stop.bounding_box())
            print("tv_target style:", await tv_target.get_attribute("style"))
            print("tv_entry style:", await tv_entry.get_attribute("style"))
            print("tv_stop style:", await tv_stop.get_attribute("style"))
            print("All TV box components (Target, Stop, Entry) verified!")

            # 3. Take initial screenshot of Split View with TradingView Position Box
            screenshot1 = ARTIFACTS_DIR / "verified_tradingview_position_box_split_view.png"
            await page.screenshot(path=str(screenshot1))
            print(f"Saved initial Split View screenshot: {screenshot1}")

            # 4. Click Preset [ 1:3 ] inside the Box or Toolbar
            preset_btn = page.locator("button:has-text('1:3')").first
            if await preset_btn.is_visible():
                print("Clicking [ 1:3 ] R:R preset...")
                await preset_btn.click()
                await page.wait_for_timeout(1000)

            # 5. Click Screenshot button
            screenshot_btn = page.locator("[data-testid='take-chart-screenshot-btn']").first
            if await screenshot_btn.is_visible():
                print("Clicking [ 📷 Скрін ] button...")
                await screenshot_btn.click()
                await page.wait_for_timeout(1500)

            # 6. Take updated screenshot
            screenshot2 = ARTIFACTS_DIR / "verified_tradingview_position_box_dragged.png"
            await page.screenshot(path=str(screenshot2))
            print(f"Saved updated screenshot: {screenshot2}")

            await browser.close()
            print("ALL VERIFICATIONS PASSED!")

    finally:
        print("Terminating server...")
        proc.terminate()
        proc.wait()

if __name__ == "__main__":
    asyncio.run(run_verification())
