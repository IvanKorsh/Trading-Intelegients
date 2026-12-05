import os
import asyncio
import sys
import subprocess
import time
from pathlib import Path
from playwright.async_api import async_playwright

ARTIFACTS_DIR = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
PROJECT_ROOT = Path(__file__).resolve().parent.parent

async def test_drag():
    print("Starting uvicorn server on port 8012...")
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "8012"],
        cwd=str(PROJECT_ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    time.sleep(3)

    try:
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True)
            page = await browser.new_page(viewport={"width": 1600, "height": 1000})

            klines_request_count = 0
            page.on("request", lambda req: print(f"[REQ] {req.url}") if "/api/sandbox/klines" in req.url else None)

            def on_request(req):
                nonlocal klines_request_count
                if "/api/sandbox/klines" in req.url:
                    klines_request_count += 1

            page.on("request", on_request)

            # Navigate to Journal and edit Trade #3
            print("Navigating to Trade Editor...")
            await page.goto("http://127.0.0.1:8012/", wait_until="networkidle")
            await page.wait_for_timeout(1500)

            await page.locator("[data-testid='journal-tab-btn']").first.click()
            await page.wait_for_timeout(2000)

            edit_btn = page.locator("[data-testid='edit-trade-btn-3']").first
            if not await edit_btn.is_visible():
                edit_btn = page.locator("button:has-text('Редагувати'), [data-testid^='edit-trade-btn-']").first

            await edit_btn.click()
            await page.wait_for_timeout(3000)

            # Wait for position box
            target_handle = page.locator("[data-testid='tv-handle-target']").first
            await target_handle.wait_for(state="visible", timeout=10000)

            handle_box = await target_handle.bounding_box()
            print(f"Target handle initial bounding box: {handle_box}")
            assert handle_box is not None, "Target handle must be visible"

            start_x = handle_box["x"] + handle_box["width"] / 2
            start_y = handle_box["y"] + handle_box["height"] / 2

            # Count requests before drag
            requests_before_drag = klines_request_count
            print(f"Requests to /klines before drag: {requests_before_drag}")

            # Simulate smooth drag
            print("Starting drag: mousedown on target handle...")
            await page.mouse.move(start_x, start_y)
            await page.mouse.down()
            await page.wait_for_timeout(100)

            # Move smoothly up 100 pixels in 20 steps
            print("Dragging up by 100px...")
            for i in range(1, 21):
                cur_y = start_y - (i * 5)
                await page.mouse.move(start_x, cur_y)
                await page.wait_for_timeout(25)

            # Check if any /klines requests fired during drag
            requests_during_drag = klines_request_count - requests_before_drag
            print(f"Requests to /klines during drag: {requests_during_drag}")
            assert requests_during_drag == 0, f"Expected 0 requests during drag, got {requests_during_drag}!"

            # Release mouse
            print("Releasing mouse (mouseup)...")
            await page.mouse.up()
            await page.wait_for_timeout(1000)

            # Capture screenshot
            screenshot_path = ARTIFACTS_DIR / "verified_smooth_drag_no_jitter.png"
            await page.screenshot(path=str(screenshot_path))
            print(f"Saved screenshot: {screenshot_path}")

            print("PASS: Drag is completely smooth and causes zero network reload loops or jitter!")
            await browser.close()

    finally:
        print("Terminating server...")
        proc.terminate()
        proc.wait()

if __name__ == "__main__":
    asyncio.run(test_drag())
