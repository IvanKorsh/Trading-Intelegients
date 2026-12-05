import os
import sys
import time
import tempfile
import subprocess
from pathlib import Path
import httpx
from playwright.sync_api import sync_playwright

def wait_for_server(url: str, timeout: float = 20.0):
    start = time.time()
    while time.time() - start < timeout:
        try:
            r = httpx.get(url, timeout=1.0)
            if r.status_code == 200:
                return True
        except Exception:
            time.sleep(0.3)
    raise TimeoutError(f"Server at {url} did not respond within {timeout}s")

def test_qa01_trade_editor_layout_resolutions():
    temp_dir = Path(tempfile.mkdtemp(prefix="trading_qa01_layout_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    test_db = temp_dir / "qa01.db"
    test_data = temp_dir / "data"
    test_attachments = test_data / "attachments"
    test_backups = test_data / "backups"
    test_attachments.mkdir(parents=True, exist_ok=True)
    test_backups.mkdir(parents=True, exist_ok=True)

    env = os.environ.copy()
    env["DB_PATH"] = str(test_db)
    env["DATA_DIR"] = str(test_data)
    env["ATTACHMENTS_DIR"] = str(test_attachments)
    env["BACKUPS_DIR"] = str(test_backups)
    env["DATABASE_URL"] = f"sqlite:///{test_db.as_posix()}"

    # 1. Run migrations on isolated test DB
    mig_res = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        env=env,
        capture_output=True,
        text=True
    )
    assert mig_res.returncode == 0, f"Alembic migration failed: {mig_res.stderr}"

    port = 8894
    base_url = f"http://127.0.0.1:{port}"

    proc = subprocess.Popen(
        [
            sys.executable,
            "-m", "uvicorn", "backend.main:app",
            "--host", "127.0.0.1",
            "--port", str(port),
            "--no-access-log"
        ],
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE
    )

    try:
        assert wait_for_server(f"{base_url}/api/health"), "Backend failed to launch"

        # 2. Seed an account
        httpx.post(f"{base_url}/api/v1/accounts", json={
            "name": "FTMO Challenge 100k (Step 1)",
            "provider": "FTMO",
            "account_type": "Prop Challenge",
            "initial_balance": 100000,
            "currency": "USD",
            "default_risk_pct": 0.5,
            "is_active": True
        })

        # 3. Test resolutions required by user: 1920, 1440, 1280, 1024 at 100% and 125%
        test_configs = [
            (1920, 1080, 1.0, "qa01_after_1920x1080_100.png"),
            (1440, 900, 1.0, "qa01_after_1440x900_100.png"),
            (1280, 800, 1.0, "qa01_after_1280x800_100.png"),
            (1024, 768, 1.0, "qa01_after_1024x768_100.png"),
            (1920, 1080, 1.25, "qa01_after_1920x1080_125.png"),
            (1440, 900, 1.25, "qa01_after_1440x900_125.png"),
            (1280, 800, 1.25, "qa01_after_1280x800_125.png"),
            (1024, 768, 1.25, "qa01_after_1024x768_125.png"),
        ]

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)

            for w, h, scale, filename in test_configs:
                context = browser.new_context(
                    viewport={"width": int(w / scale), "height": int(h / scale)},
                    device_scale_factor=scale
                )
                page = context.new_page()
                page.goto(base_url)
                page.wait_for_timeout(800)

                # Navigate to Editor
                page.locator("[data-testid='editor-tab-btn']").click()
                page.wait_for_timeout(800)

                # Fill instrument to show category badge & chips
                inst_input = page.locator("input[placeholder*='EURUSD']").first
                inst_input.fill("EURUSD")
                page.wait_for_timeout(300)

                # Set values in ExecutionCard to check text readability
                page.locator("input[value='0.5'], input[type='number']").first.fill("0.5")
                page.locator("input[placeholder*='2.5']").first.fill("2.5")
                page.locator("[data-testid='realized-r-input']").first.fill("2.4")

                # Verify IdeaHeader input and Status select bounds do NOT collide
                inst_box = inst_input.bounding_box()
                status_select = page.locator("select").first
                status_box = status_select.bounding_box()

                assert inst_box is not None, "Instrument input box not found"
                assert status_box is not None, "Status select box not found"

                # Check no horizontal overlap if on the same vertical line
                if abs(inst_box["y"] - status_box["y"]) < 20:
                    assert inst_box["x"] + inst_box["width"] <= status_box["x"], (
                        f"Overlap detected: Instrument right={inst_box['x'] + inst_box['width']}, Status left={status_box['x']}"
                    )

                # Screenshot
                out_path = artifacts_dir / filename
                page.screenshot(path=str(out_path))
                print(f"Captured {filename} at {w}x{h} (scale {scale})")

                context.close()

            browser.close()

    finally:
        try:
            proc.terminate()
            proc.wait(timeout=3)
        except Exception:
            pass
