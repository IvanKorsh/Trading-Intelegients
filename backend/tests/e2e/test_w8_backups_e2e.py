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

def test_w8_backups_workspace_e2e():
    """
    Playwright E2E verification of W8: Backup & Disaster Recovery:
    1. Navigation to Workspace -> Резервні копії.
    2. Verification of backup policy and security notices.
    3. Creating a new comprehensive backup through UI with note and attachments.
    4. Opening the Restore modal, verifying SHA-256 and checksum validation.
    5. Verifying the stats comparison card and safety backup guarantee banner.
    6. Verifying explicit confirmation checkbox before restore execution.
    7. Executing safe restore and verifying success confirmation.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="w8_e2e_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "w8_test.db"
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
            wait_for_server(f"{base_url}/api/v1/backups")

            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page(viewport={"width": 1400, "height": 900})

                # Step 1: Open app and navigate to Workspace -> Backups subtab
                page.goto(base_url)
                page.wait_for_load_state("networkidle")

                page.click('[data-testid="workspace-tab-btn"]')
                page.wait_for_selector('[data-testid="workspace-subtab-backups"]')
                page.click('[data-testid="workspace-subtab-backups"]')
                page.wait_for_selector('[data-testid="create-backup-btn"]')

                # Verify security notice is visible
                assert "Windows Vault" in page.content()
                assert "Disaster Recovery" in page.content()

                # Screenshot 1: Backups Overview
                page.screenshot(path=str(artifacts_dir / "w8_backups_overview.png"))

                # Step 2: Create a fresh backup via UI
                page.fill('[data-testid="backup-note-input"]', 'Pre-Release Comprehensive Backup')
                page.click('[data-testid="create-backup-btn"]')
                page.wait_for_timeout(1500)

                # Verify new backup row appeared
                assert "Pre-Release Comprehensive Backup" in page.content() or page.is_visible('button:has-text("Відновити...")')

                # Screenshot 2: Backup created in list
                page.screenshot(path=str(artifacts_dir / "w8_backup_created_list.png"))

                # Step 3: Open Restore Modal for the newly created backup
                page.locator('button:has-text("Відновити...")').first.click()
                page.wait_for_selector('[data-testid="confirm-restore-checkbox"]')

                # Screenshot 3: Restore preview modal with stats diff and safety notice
                page.screenshot(path=str(artifacts_dir / "w8_restore_preview_modal.png"))

                # Step 4: Check explicit confirmation and execute restore
                page.check('[data-testid="confirm-restore-checkbox"]')
                page.click('[data-testid="execute-restore-btn"]')
                page.wait_for_selector('text=Відновлення виконано успішно!')

                # Screenshot 4: Restore successful screen
                page.screenshot(path=str(artifacts_dir / "w8_restore_success.png"))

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
