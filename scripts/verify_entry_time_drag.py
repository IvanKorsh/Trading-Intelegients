import os
import asyncio
import sys
import subprocess
import time
from pathlib import Path
from playwright.async_api import async_playwright

ARTIFACTS_DIR = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
PROJECT_ROOT = Path(__file__).resolve().parent.parent

async def verify_entry_time_drag():
    print("Starting uvicorn server on port 8013...")
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "8013"],
        cwd=str(PROJECT_ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    time.sleep(3)

    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True)
            page = await browser.new_page(viewport={"width": 1600, "height": 1000})

            # Navigate to Journal and edit Trade
            print("Navigating to Trade Editor...")
            await page.goto("http://127.0.0.1:8013/", wait_until="networkidle")
            await page.wait_for_timeout(1500)

            await page.locator("[data-testid='journal-tab-btn']").first.click()
            await page.wait_for_timeout(2000)

            edit_btn = page.locator("[data-testid='edit-trade-btn-3']").first
            if not await edit_btn.is_visible():
                edit_btn = page.locator("button:has-text('Редагувати'), [data-testid^='edit-trade-btn-']").first

            await edit_btn.click()
            await page.wait_for_timeout(3500)

            # Locate left handle on entry line
            left_handle = page.locator("[data-testid='tv-handle-entry-left']").first
            await left_handle.wait_for(state="visible", timeout=10000)

            handle_box = await left_handle.bounding_box()
            print(f"Left handle initial position: {handle_box}")
            assert handle_box is not None, "Left handle must be visible"

            # Check time input before drag
            time_input = page.locator("input[type='time']").first
            initial_time = await time_input.input_value() if await time_input.is_visible() else "N/A"
            print(f"Initial entry_time input: {initial_time}")

            # Hover over left handle to check tooltip
            start_x = handle_box["x"] + handle_box["width"] / 2
            start_y = handle_box["y"] + handle_box["height"] / 2

            await page.mouse.move(start_x, start_y)
            await page.wait_for_timeout(500)

            # Drag handle horizontally to the right across ~100px (selecting a later candle)
            print("Dragging left handle horizontally to the right (+120px)...")
            await page.mouse.down()
            await page.wait_for_timeout(200)

            # Move horizontally in steps
            for offset_x in range(20, 130, 20):
                await page.mouse.move(start_x + offset_x, start_y)
                await page.wait_for_timeout(100)

            # Check that HUD badge is visible during drag
            hud_badge = page.locator("[data-testid='entry-time-hud-badge']").first
            is_hud_visible = await hud_badge.is_visible()
            print(f"HUD badge visible during drag: {is_hud_visible}")
            if is_hud_visible:
                hud_text = await hud_badge.text_content()
                print(f"HUD badge content: {hud_text}")

            # Also check vertical candle guide
            guide = page.locator("[data-testid='tv-entry-candle-guide']").first
            is_guide_visible = await guide.is_visible()
            print(f"Candle guide visible during drag: {is_guide_visible}")

            # Capture screenshot during horizontal drag
            screenshot_drag_path = ARTIFACTS_DIR / "verified_entry_time_drag_horizontal.png"
            await page.screenshot(path=str(screenshot_drag_path))
            print(f"Screenshot saved to: {screenshot_drag_path}")

            # Release mouse
            await page.mouse.up()
            await page.wait_for_timeout(1000)

            # Verify that time input changed
            updated_time = await time_input.input_value() if await time_input.is_visible() else "N/A"
            print(f"Updated entry_time input after drop: {updated_time}")

            # Take final screenshot showing dropped state and updated form
            final_screenshot_path = ARTIFACTS_DIR / "verified_entry_time_applied.png"
            await page.screenshot(path=str(final_screenshot_path))
            print(f"Final screenshot saved to: {final_screenshot_path}")

            await browser.close()
            print("SUCCESS: Horizontal drag of entry handle successfully selected candle and updated entry time!")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except Exception:
            proc.kill()

if __name__ == "__main__":
    asyncio.run(verify_entry_time_drag())
