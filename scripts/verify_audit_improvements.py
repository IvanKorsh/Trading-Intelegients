import os
import asyncio
import sys
import subprocess
import time
import urllib.request
import json
from pathlib import Path
from playwright.async_api import async_playwright

ARTIFACTS_DIR = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
PROJECT_ROOT = Path(__file__).resolve().parent.parent


async def verify_all_stages():
    print("Starting uvicorn server on port 8014...")
    proc = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", "8014"],
        cwd=str(PROJECT_ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
    )
    time.sleep(3)

    try:
        base_url = "http://127.0.0.1:8014"

        # 1. Verify Stage 1: Historical Klines Window & SQLite Cache
        print("[Stage 1] Testing historical klines window & SQLite cache...")
        t0 = time.perf_counter()
        url_klines = f"{base_url}/api/sandbox/klines?symbol=BTCUSDT&timeframe=5m&limit=100&target_date=2026-11-12&target_time=14:00&force_refresh=true"
        with urllib.request.urlopen(url_klines, timeout=15) as resp:
            data1 = json.loads(resp.read().decode("utf-8"))
        t1 = (time.perf_counter() - t0) * 1000
        print(f"First fetch (network): {data1['candles_count']} candles, window={data1.get('window')}, cached={data1.get('cached')}, took {t1:.1f}ms")
        assert data1["candles_count"] > 0

        t0_cache = time.perf_counter()
        url_klines_cached = f"{base_url}/api/sandbox/klines?symbol=BTCUSDT&timeframe=5m&limit=100&target_date=2026-11-12&target_time=14:00"
        with urllib.request.urlopen(url_klines_cached, timeout=5) as resp:
            data2 = json.loads(resp.read().decode("utf-8"))
        t2 = (time.perf_counter() - t0_cache) * 1000
        print(f"Second fetch (SQLite cache): {data2['candles_count']} candles, cached={data2.get('cached')}, took {t2:.1f}ms")
        assert data2.get("cached") is True, "Expected second call to be served from SQLite cache!"

        # 2. Verify Stage 2: Audit Summary API
        print("[Stage 2] Testing /api/sandbox/audit-summary endpoint...")
        with urllib.request.urlopen(f"{base_url}/api/sandbox/audit-summary", timeout=5) as resp:
            summary_data = json.loads(resp.read().decode("utf-8"))
        print(f"Audit summary response: total_audited={summary_data['total_audited']}, bad_be={summary_data['bad_be_count']}, stop_hunt={summary_data['stop_hunt_count']}")

        # 3. Verify UI in Playwright (Analytics Post-Exit Summary Card & Refactored Chart)
        async with async_playwright() as p:
            browser = await p.chromium.launch(headless=True)
            page = await browser.new_page(viewport={"width": 1600, "height": 1050})

            print("[UI] Opening Analytics Dashboard...")
            await page.goto(f"{base_url}/", wait_until="networkidle")
            await page.wait_for_timeout(2000)

            audit_card = page.locator("[data-testid='post-exit-audit-summary-card']").first
            await audit_card.wait_for(state="visible", timeout=10000)
            await audit_card.scroll_into_view_if_needed()
            await page.wait_for_timeout(500)

            analytics_shot = ARTIFACTS_DIR / "verified_analytics_post_exit_audit_card.png"
            await page.screenshot(path=str(analytics_shot))
            print(f"Saved Analytics screenshot: {analytics_shot}")

            await browser.close()
            print("ALL STAGES VERIFIED SUCCESSFULLY!")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except Exception:
            proc.kill()


if __name__ == "__main__":
    asyncio.run(verify_all_stages())
