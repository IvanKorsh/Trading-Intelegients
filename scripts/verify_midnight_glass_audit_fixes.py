import os
import asyncio
import sys
import subprocess
import time
from pathlib import Path
from playwright.async_api import async_playwright

ARTIFACTS_DIR = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
PROJECT_ROOT = Path(__file__).resolve().parent.parent


async def verify_midnight_glass():
    print("Starting uvicorn server on port 8015...")
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "8015"],
        cwd=str(PROJECT_ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    time.sleep(3)

    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True)
            page = await browser.new_page(viewport={"width": 1600, "height": 950})

            # Enable Midnight Glass theme in localStorage
            await page.goto("http://127.0.0.1:8015/", wait_until="networkidle")
            await page.evaluate("localStorage.setItem('trading_intel_ui_theme', 'midnight_glass')")
            await page.reload(wait_until="networkidle")
            await page.wait_for_timeout(2000)

            # 1. Navigate to Midnight Journal
            print("Opening Midnight Glass Journal...")
            await page.locator("[data-testid='midnight-nav-journal']").first.click()
            await page.wait_for_timeout(2500)

            journal_shot = ARTIFACTS_DIR / "verified_midnight_journal_fixed.png"
            await page.screenshot(path=str(journal_shot))
            print(f"Saved Midnight Journal screenshot: {journal_shot}")

            # Expand first multi-execution trade to verify sub-table
            first_row = page.locator("tr[data-testid^='journal-idea-row-']").nth(1)
            if await first_row.is_visible():
                await first_row.locator("button").first.click()
                await page.wait_for_timeout(600)
                journal_expanded_shot = ARTIFACTS_DIR / "verified_midnight_journal_expanded.png"
                await page.screenshot(path=str(journal_expanded_shot))
                print(f"Saved Expanded Midnight Journal screenshot: {journal_expanded_shot}")

            # 2. Click Edit on a multi-execution trade to verify Midnight Trade Editor & Sticky Right Chart
            print("Opening Midnight Trade Editor...")
            edit_btn = page.locator("[data-testid^='edit-trade-btn-']").nth(1)
            await edit_btn.click()
            await page.wait_for_timeout(3500)

            # Scroll down inside <main> to the Execution Cards at the bottom
            main_el = page.locator("main").first
            await main_el.evaluate("el => el.scrollTo({ top: el.scrollHeight, behavior: 'instant' })")
            await page.wait_for_timeout(1000)

            editor_scrolled_shot = ARTIFACTS_DIR / "verified_midnight_editor_sticky_and_cards.png"
            await page.screenshot(path=str(editor_scrolled_shot))
            print(f"Saved Midnight Editor scrolled screenshot: {editor_scrolled_shot}")

            await browser.close()
            print("MIDNIGHT GLASS UI VERIFICATION COMPLETE!")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    asyncio.run(verify_midnight_glass())
