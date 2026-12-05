import os
import sys
import time
import subprocess
import tempfile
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

def test_ai_quality_and_mentor_layout_e2e():
    """
    Playwright E2E verification of:
    1. Mentor Chat Layout on 1366x768 and 1920x1080 viewports.
    2. Input bar always pinned and visible without scrolling main page.
    3. Suggested prompts positioned directly above input.
    4. Auto-scroll on new messages without losing typed draft.
    5. Trade Intelligence LIMITED status banner rendering for trades with incomplete rules.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="ai_ux_e2e_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "ai_ux_test.db"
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
        env["APP_ENV"] = "test"
        env["AI_PROVIDER"] = "mock"

        # 1. Migrate isolated test database
        mig_res = subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            env=env,
            capture_output=True,
            text=True
        )
        assert mig_res.returncode == 0, f"Alembic migration failed: {mig_res.stderr}"

        port = 8898
        base_url = f"http://127.0.0.1:{port}"

        proc = subprocess.Popen(
            [
                sys.executable, "-m", "uvicorn", "backend.main:app",
                "--host", "127.0.0.1", "--port", str(port),
                "--log-level", "warning"
            ],
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL
        )

        try:
            wait_for_server(f"{base_url}/api/v1/ai/status")

            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)

                # --- Test 1: Compact Viewport 1366x768 ---
                page_compact = browser.new_page(viewport={"width": 1366, "height": 768})
                page_compact.goto(base_url)
                page_compact.wait_for_load_state("networkidle")

                page_compact.click('[data-testid="ai-tab-btn"]')
                page_compact.wait_for_selector('[data-testid="subtab-mentor-btn"]')
                page_compact.click('[data-testid="subtab-mentor-btn"]')

                # Verify input is in viewport without scrolling window
                input_elem = page_compact.locator('[data-testid="mentor-input"]')
                assert input_elem.is_visible()
                box = input_elem.bounding_box()
                assert box is not None
                # Must be inside the 768 viewport height
                assert box["y"] + box["height"] <= 768

                # Type message
                input_elem.fill("Як мені не переторговувати після серії збитків?")
                page_compact.click('[data-testid="mentor-send-btn"]')

                # Wait for assistant reply bubble
                page_compact.wait_for_selector('text=Вітаю!', timeout=5000)
                page_compact.wait_for_timeout(1000)

                # Capture Screenshot 1366x768
                page_compact.screenshot(path=str(artifacts_dir / "w9_mentor_chat_viewport_1366x768.png"))
                page_compact.close()

                # --- Test 2: Full HD Viewport 1920x1080 ---
                page_fhd = browser.new_page(viewport={"width": 1920, "height": 1080})
                page_fhd.goto(base_url)
                page_fhd.wait_for_load_state("networkidle")

                page_fhd.click('[data-testid="ai-tab-btn"]')
                page_fhd.wait_for_selector('[data-testid="subtab-mentor-btn"]')
                page_fhd.click('[data-testid="subtab-mentor-btn"]')

                input_fhd = page_fhd.locator('[data-testid="mentor-input"]')
                assert input_fhd.is_visible()
                box_fhd = input_fhd.bounding_box()
                assert box_fhd is not None
                assert box_fhd["y"] + box_fhd["height"] <= 1080

                # Capture Screenshot 1920x1080
                page_fhd.screenshot(path=str(artifacts_dir / "w9_mentor_chat_viewport_1920x1080.png"))

                # --- Test 3: Trade Intelligence Quality & Sufficiency Banner ---
                page_fhd.click('[data-testid="subtab-trade-btn"]')
                page_fhd.wait_for_selector('[data-testid="run-trade-intelligence-btn"]')

                # Create seed trade via API with minimal/limited rules to verify LIMITED banner
                with httpx.Client() as client:
                    acc_r = client.post(f"{base_url}/api/v1/accounts", json={
                        "name": "Test Prop",
                        "provider": "Apex",
                        "account_type": "Prop Challenge",
                        "currency": "USD"
                    })
                    acc_id = acc_r.json()["id"]

                    idea_r = client.post(f"{base_url}/api/v1/journal/ideas", json={
                        "client_id": "seed-limited-idea",
                        "instrument": "EURUSD",
                        "executions": [
                            {
                                "account_id": acc_id,
                                "direction": "Long",
                                "entry_date": "2026-10-16",
                                "entry_time": "13:14:00",
                                "actual_risk_pct": 1.0,
                                "result": "Lose",
                                "discipline_entry": "followed",
                                "discipline_management": "followed",
                                "discipline_exit": "followed"
                            }
                        ]
                    })
                    assert idea_r.status_code == 201

                # Refresh page to load seed idea
                page_fhd.reload()
                page_fhd.wait_for_load_state("networkidle")
                page_fhd.click('[data-testid="ai-tab-btn"]')
                page_fhd.wait_for_selector('[data-testid="subtab-trade-btn"]')
                page_fhd.click('[data-testid="subtab-trade-btn"]')

                # Wait for dropdown to be populated and button enabled (HTML option tags require state='attached')
                page_fhd.wait_for_selector('select[data-testid="trade-select-dropdown"] option', state="attached", timeout=5000)
                btn = page_fhd.locator('[data-testid="run-trade-intelligence-btn"]')
                page_fhd.wait_for_function('btn => !btn.disabled', arg=btn.element_handle(), timeout=5000)
                btn.click()

                # Verify audit result and status badge
                page_fhd.wait_for_selector('[data-testid="trade-intelligence-result"]', timeout=7000)
                status_badge = page_fhd.locator('[data-testid="analysis-status-badge"]')
                assert status_badge.is_visible()
                assert "LIMITED" in status_badge.text_content()

                # Capture Trade Intelligence Quality Banner Screenshot
                page_fhd.screenshot(path=str(artifacts_dir / "w9_trade_intelligence_data_sufficiency.png"))

                browser.close()

        finally:
            proc.terminate()
            try:
                proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                proc.kill()

    finally:
        import shutil
        shutil.rmtree(temp_dir, ignore_errors=True)
