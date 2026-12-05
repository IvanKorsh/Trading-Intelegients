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
    print("Starting uvicorn server on port 8003...")
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "8003"],
        cwd=str(PROJECT_ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    time.sleep(3)

    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True)
            page = await browser.new_page(viewport={"width": 1400, "height": 950})

            # Navigate to Journal
            print("Navigating to Journal view...")
            await page.goto("http://127.0.0.1:8003/", wait_until="networkidle")
            await page.wait_for_timeout(1500)

            # Click Journal tab
            await page.locator("[data-testid='journal-tab-btn']").click()
            await page.wait_for_timeout(2000)

            # Edit trade #116
            print("Clicking Edit button for trade #116...")
            edit_btn = page.locator("[data-testid='edit-trade-btn-116']").first
            await edit_btn.wait_for(state="visible", timeout=10000)
            await edit_btn.click()
            await page.wait_for_timeout(3000)

            # 1. Scroll directly to Description Blocks section
            blocks_elem = page.locator("text='РОБОЧА ОБЛАСТЬ АНАЛІЗУ'").first
            await blocks_elem.scroll_into_view_if_needed()
            await page.wait_for_timeout(1000)
            screenshot_blocks = ARTIFACTS_DIR / "verified_journal_edit_block_screenshots.png"
            await page.screenshot(path=str(screenshot_blocks))
            print(f"Saved block screenshots capture: {screenshot_blocks}")

            # 2. Scroll directly to Execution section
            exec_elem = page.locator("text='ВИКОНАННЯ ТА ВИХІД'").first
            await exec_elem.scroll_into_view_if_needed()
            await page.wait_for_timeout(1000)
            screenshot_execs = ARTIFACTS_DIR / "verified_journal_edit_exit_screenshots.png"
            await page.screenshot(path=str(screenshot_execs))
            print(f"Saved exit screenshots capture: {screenshot_execs}")

            await browser.close()
    finally:
        print("Stopping uvicorn server...")
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except Exception:
            proc.kill()

if __name__ == "__main__":
    asyncio.run(run_verification())
