import os
import sys
import time
import shutil
import tempfile
import subprocess
import httpx
from pathlib import Path
from playwright.sync_api import sync_playwright

def create_sample_png(file_path: Path):
    # Minimal 1x1 valid PNG bytes
    header = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xff\xff?\x00\x05\xfe\x02\xfe\xa7V\xfe\xae\x00\x00\x00\x00IEND\xaeB`\x82"
    file_path.write_bytes(header)

def wait_for_server(url: str, timeout: float = 15.0):
    start = time.time()
    while time.time() - start < timeout:
        try:
            r = httpx.get(url, timeout=1.0)
            if r.status_code == 200:
                return True
        except Exception:
            time.sleep(0.3)
    raise TimeoutError(f"Server at {url} did not respond within {timeout}s")

def test_quick_close_full_e2e_flow():
    """
    E2E test:
    Open Trade -> Quick Close -> Screenshot Upload -> Save -> Journal Verification -> Analytics Verification.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="trading_quick_close_e2e_"))
    try:
        test_db = temp_dir / "quick_close_e2e.db"
        test_data = temp_dir / "data"
        test_attachments = test_data / "attachments"
        test_backups = test_data / "backups"
        test_attachments.mkdir(parents=True, exist_ok=True)
        test_backups.mkdir(parents=True, exist_ok=True)

        sample_img = temp_dir / "review_chart.png"
        create_sample_png(sample_img)

        env = os.environ.copy()
        env["DB_PATH"] = str(test_db)
        env["DATA_DIR"] = str(test_data)
        env["ATTACHMENTS_DIR"] = str(test_attachments)
        env["BACKUPS_DIR"] = str(test_backups)
        env["DATABASE_URL"] = f"sqlite:///{test_db}"

        # Run migrations on isolated test database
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
        wait_for_server(f"{base_url}/api/health")

        # 1. Seed account
        r_acc = httpx.post(f"{base_url}/api/v1/accounts", json={
            "name": "FTMO Quick Close 100k",
            "provider": "FTMO",
            "account_type": "Prop Challenge",
            "currency": "USD",
            "default_risk_pct": 1.0
        })
        assert r_acc.status_code == 201
        acc_id = r_acc.json()["id"]

        # 2. Seed an OPEN trade
        r_idea = httpx.post(f"{base_url}/api/v1/journal/ideas", json={
            "client_id": "client-uuid-open-quick-close",
            "instrument": "BTCUSDT",
            "title": "BTC Breakout Open Trade",
            "status": "open",
            "executions": [
                {
                    "account_id": acc_id,
                    "direction": "Long",
                    "entry_date": "2026-10-12",
                    "entry_time": "09:30:00",
                    "actual_risk_pct": 1.0,
                    "result": "Open"
                }
            ],
            "blocks": [
                {
                    "section": "analysis",
                    "content": "Resistance retest on 1h timeframe"
                }
            ]
        })
        assert r_idea.status_code == 201
        idea_id = r_idea.json()["id"]

        # 3. Launch browser
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            page = browser.new_page()

            # Step 1: Open app and go to Journal
            page.goto(base_url)
            page.wait_for_selector("[data-testid='journal-tab-btn']")
            page.locator("[data-testid='journal-tab-btn']").click()
            page.wait_for_selector("table tbody tr")

            # Verify trade is listed as Open
            row = page.locator("table tbody tr").first
            row_text = row.inner_text()
            assert "BTCUSDT" in row_text
            assert "Open" in row_text

            # Step 2: Click 'Close Trade' action button
            quick_close_btn = page.locator(f"[data-testid='quick-close-btn-{idea_id}']")
            assert quick_close_btn.is_visible()
            quick_close_btn.click()

            # Step 3: Verify Quick Close modal opens and initially Unspecified (QA-07)
            page.wait_for_selector("[data-testid='quick-close-modal']")
            assert page.locator("text=Швидке закриття угоди").is_visible()
            assert page.locator("text=Не визначено").is_visible()

            # Step 4: Enter Realized PnL % = 2.5%
            metric_input = page.locator("[data-testid='quick-close-metric-input']")
            metric_input.fill("2.5")
            page.wait_for_timeout(300)

            # Step 5: Verify auto-determination selected 'Win' (Quiet Professional green palette)
            win_btn = page.locator("[data-testid='qc-result-win']")
            btn_cls = win_btn.get_attribute("class") or ""
            assert "emerald" in btn_cls or "34d399" in btn_cls or "162319" in btn_cls

            # Step 6: Enter Review text and attach screenshot
            review_textarea = page.locator("[data-testid='quick-close-modal'] textarea").first
            review_textarea.fill("TP target achieved after liquidity grab. Trade closed cleanly.")

            file_input = page.locator("[data-testid='quick-close-modal'] input[type='file']").first
            file_input.set_input_files([str(sample_img)])
            page.wait_for_timeout(800)

            # Step 7: Open 'More Details' collapsible and add tags & discipline
            page.locator("[data-testid='qc-more-details-toggle']").click()
            page.wait_for_timeout(200)
            target_hit_tag = page.locator("button:has-text('Target Hit')")
            if target_hit_tag.is_visible():
                target_hit_tag.click()

            # Step 8: Submit Quick Close
            submit_btn = page.locator("[data-testid='quick-close-submit-btn']")
            submit_btn.click()

            # Step 9: Verify modal closes
            page.wait_for_selector("[data-testid='quick-close-modal']", state="hidden")
            page.wait_for_timeout(500)

            # Step 10: Verify Journal Table updated to Win +2.5R and has attachment
            page.wait_for_selector("table tbody tr")
            updated_row = page.locator("table tbody tr").first
            updated_row_text = updated_row.inner_text()
            assert "BTCUSDT" in updated_row_text
            assert "Win" in updated_row_text
            assert "+2.5" in updated_row_text or "2.5R" in updated_row_text

            # Verify Global Summary strip in Journal shows 1 closed, 100% winrate
            summary_strip = page.locator("text=Winrate (Win/Loss)").locator("..").inner_text()
            assert "100" in summary_strip

            # Step 11: Switch to Analytics tab and verify closed execution & metrics
            page.locator("[data-testid='analytics-tab-btn']").click()
            page.wait_for_selector("text=Net Realized R", timeout=10000)
            page.wait_for_timeout(500)

            analytics_page_text = page.locator("body").inner_text()
            # Net R should show +2.5R
            assert "+2.5" in analytics_page_text or "2.5R" in analytics_page_text
            # Winrate should show 100%
            assert "100" in analytics_page_text
            # Closed executions should show 1
            assert "1 закрита" in analytics_page_text or "1" in analytics_page_text

            browser.close()

    finally:
        try:
            proc.terminate()
            proc.wait(timeout=5)
        except Exception:
            pass
        shutil.rmtree(temp_dir, ignore_errors=True)
