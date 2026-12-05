import asyncio
import os
import sys
import time
import subprocess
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
            page = await browser.new_page(viewport={"width": 1400, "height": 900})

            # -------------------------------------------------------------
            # TEST 1: Visual Position Tool with DB Instruments & Twelve Data (NQ)
            # -------------------------------------------------------------
            print("Navigating to Sandbox Visual Position Tool...")
            await page.goto("http://127.0.0.1:8003/#/sandbox/chart", wait_until="networkidle")
            await page.wait_for_timeout(2000)

            # Wait for chart container
            chart_container = page.locator("[data-testid='sandbox-chart-container']")
            await chart_container.wait_for(state="visible", timeout=10000)

            # Wait for DB instruments to populate in the dropdown
            select_locator = page.locator("[data-testid='sandbox-instrument-select']")
            await select_locator.wait_for(state="visible", timeout=5000)

            # Click NQ quick button
            print("Selecting NQ from database instruments...")
            nq_btn = page.locator("[data-testid='quick-symbol-NQ']")
            await nq_btn.click()
            await page.wait_for_timeout(3500)

            # Enter API key and toggle visibility with Eye button
            api_key_input = page.locator("[data-testid='sandbox-apikey-input']")
            await api_key_input.fill("demo_test_key_8899")
            await page.wait_for_timeout(500)

            eye_btn = page.locator("[data-testid='toggle-apikey-visibility-btn']")
            await eye_btn.click() # Reveal key as text
            await page.wait_for_timeout(500)

            # Set position levels for visual position tool
            await page.locator("[data-testid='sandbox-entry-input']").fill("685")
            await page.locator("[data-testid='sandbox-sl-input']").fill("675")
            await page.locator("[data-testid='sandbox-tp-input']").fill("715")
            await page.wait_for_timeout(1000)

            screenshot_path = ARTIFACTS_DIR / "verified_sandbox_twelvedata_nq.png"
            await page.screenshot(path=str(screenshot_path), full_page=True)
            print(f"Captured NQ Twelve Data Sandbox screenshot at: {screenshot_path}")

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
