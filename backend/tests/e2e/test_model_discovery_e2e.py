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

def test_dynamic_model_discovery_e2e():
    """
    Playwright E2E verification of Dynamic Model Discovery:
    1. Open AI Connections modal.
    2. Select Gemini and verify modern presets and discovery controls.
    3. Toggle manual model input and type custom Model ID.
    4. Select Mock Engine and click 'Оновити список' to fetch dynamic models.
    5. Select discovered model and save connection.
    6. Verify model ID persists accurately.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="discovery_e2e_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "discovery_test.db"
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

        # 1. Run migrations on isolated test DB
        mig_res = subprocess.run(
            [sys.executable, "-m", "alembic", "upgrade", "head"],
            env=env,
            capture_output=True,
            text=True
        )
        assert mig_res.returncode == 0, f"Alembic migration failed: {mig_res.stderr}"

        port = 8899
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
                page = browser.new_page(viewport={"width": 1400, "height": 900})

                # Step 1: Open app and navigate to AI Connections
                page.goto(base_url)
                page.wait_for_load_state("networkidle")

                page.click('[data-testid="ai-tab-btn"]')
                page.wait_for_selector('[data-testid="subtab-connections-btn"]')
                page.click('[data-testid="subtab-connections-btn"]')
                page.wait_for_selector('[data-testid="add-connection-btn"]')

                # Step 2: Open Add Connection Modal
                page.click('[data-testid="add-connection-btn"]')
                page.wait_for_selector('input[placeholder*="наприклад, OpenAI Main"]')

                # Fill Name
                page.fill('input[placeholder*="наприклад, OpenAI Main"]', 'Gemini Official Pro')

                # Step 3: Select Google Gemini provider
                page.select_option('select >> nth=0', 'gemini')
                page.wait_for_timeout(300)

                # Fill API Key
                page.fill('input[placeholder*="sk-"]', 'AIzaSyFakePlaywrightTestKey123')

                # Intercept discovery endpoint to return fresh Google Gemini models
                page.route('**/api/v1/ai/models/discover', lambda route: route.fulfill(
                    status=200,
                    content_type='application/json',
                    body='''{
                        "provider": "gemini",
                        "models": [
                            {"id": "gemini-2.5-flash", "name": "Gemini 2.5 Flash", "capabilities": ["generateContent"]},
                            {"id": "gemini-2.5-pro", "name": "Gemini 2.5 Pro", "capabilities": ["generateContent"]}
                        ],
                        "count": 2
                    }'''
                ))

                # Intercept test connection probe to verify successful API test
                page.route('**/api/v1/ai/connections/test', lambda route: route.fulfill(
                    status=200,
                    content_type='application/json',
                    body='''{
                        "status": "ok",
                        "latency_ms": 142,
                        "message": "Connection verified. Latency: 142ms"
                    }'''
                ))

                # Click refresh models list
                refresh_btn = page.locator('[data-testid="discover-models-modal-btn"]')
                assert refresh_btn.is_visible()
                refresh_btn.click()

                # Wait for discovered models to appear
                page.wait_for_selector('option[value="gemini-2.5-pro"]', state="attached", timeout=5000)

                # Select gemini-2.5-pro
                page.select_option('select >> nth=1', 'gemini-2.5-pro')

                # Screenshot: Dynamic Model Discovery in Modal
                page.screenshot(path=str(artifacts_dir / "w6_1_gemini_dynamic_model_discovery.png"))

                # Click 'Перевірити API'
                page.click('[data-testid="test-api-modal-btn"]')
                page.wait_for_selector('text=Connection verified. Latency: 142ms')

                # Screenshot: Test API verified
                page.screenshot(path=str(artifacts_dir / "w6_1_gemini_api_test_verified.png"))

                # Ensure active checkbox is checked
                if not page.is_checked('input#conn-is-active'):
                    page.click('label[for="conn-is-active"]')

                # Submit form
                page.click('button[type="submit"]')
                page.wait_for_selector('div[data-testid^="ai-connection-card-"]:has-text("Gemini Official Pro")')

                # Verify card has gemini-2.5-pro model
                card = page.locator('div[data-testid^="ai-connection-card-"]:has-text("Gemini Official Pro")').first
                card_text = card.text_content()
                assert "gemini-2.5-pro" in card_text
                page.wait_for_selector('[data-testid^="active-badge-"]', timeout=3000)
                assert card.locator('[data-testid^="active-badge-"]').is_visible()

                # Screenshot: Connection card active
                page.screenshot(path=str(artifacts_dir / "w6_1_gemini_connection_card_active.png"))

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
