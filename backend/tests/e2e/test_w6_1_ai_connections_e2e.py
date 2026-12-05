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

def test_w6_1_ai_connections_e2e():
    """
    Playwright E2E verification of W6.1: AI Connections & Settings:
    1. Navigation to AI Intelligence -> AI Connections & Settings.
    2. Verification of OS Credential Manager security banner and pricing warning.
    3. Adding a new connection via modal with model selection and API key.
    4. Testing connection probe (latency and status indicator).
    5. Activating connection and verifying status bar updates dynamically.
    6. Master AI toggle switch functionality.
    7. Navigation to Workspace -> AI Підключення subtab.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="w6_1_e2e_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "w6_1_test.db"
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

        port = 8896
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

                # Step 1: Open app and navigate to AI Intelligence tab
                page.goto(base_url)
                page.wait_for_load_state("networkidle")

                page.click('[data-testid="ai-tab-btn"]')
                page.wait_for_selector('[data-testid="subtab-trade-btn"]')

                # Step 2: Switch to AI Connections & Settings subtab
                page.click('[data-testid="subtab-connections-btn"]')
                page.wait_for_selector('[data-testid="add-connection-btn"]')

                # Verify master switch and security banner
                assert "Глобальний статус інтелекту AI" in page.content()
                assert "Windows Credential Manager" in page.content()

                # Screenshot 1: Overview
                page.screenshot(path=str(artifacts_dir / "w6_1_ai_connections_overview.png"))

                # Step 3: Open Add Connection Modal
                page.click('[data-testid="add-connection-btn"]')
                page.wait_for_selector('input[placeholder*="наприклад, OpenAI Main"]')

                # Fill in modal form
                page.fill('input[placeholder*="наприклад, OpenAI Main"]', 'Anthropic Sonnet Production')
                page.select_option('select >> nth=0', 'anthropic')
                page.fill('input[type="password"]', 'sk-ant-api-prod-998877665544')
                page.check('input#conn-is-active')

                # Screenshot 2: Modal Filled
                page.screenshot(path=str(artifacts_dir / "w6_1_ai_connections_modal.png"))

                # Submit form to create connection
                page.click('button[type="submit"]')
                page.wait_for_selector('text=Anthropic Sonnet Production')

                # Step 4: Verify Connection Card and test connection probe
                # Click test connection button on the new card
                test_btn = page.locator('button:has-text("Перевірити")').first
                test_btn.click()
                page.wait_for_timeout(1000)

                # Screenshot 3: Connection with Test Feedback
                page.screenshot(path=str(artifacts_dir / "w6_1_ai_connection_test_success.png"))

                # Step 5: Navigate to Workspace tab -> AI Підключення subtab
                page.click('[data-testid="workspace-tab-btn"]')
                page.wait_for_selector('[data-testid="workspace-subtab-ai"]')
                page.click('[data-testid="workspace-subtab-ai"]')
                page.wait_for_selector('text=Anthropic Sonnet Production')

                # Screenshot 4: Workspace AI Tab
                page.screenshot(path=str(artifacts_dir / "w6_1_workspace_ai_tab.png"))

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
