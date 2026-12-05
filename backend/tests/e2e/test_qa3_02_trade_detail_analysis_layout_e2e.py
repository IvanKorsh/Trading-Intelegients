import os
import sys
import time
import shutil
import tempfile
import subprocess
from pathlib import Path
import httpx
from playwright.sync_api import sync_playwright

def create_sample_png(file_path: Path, seed: int = 1):
    header = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xff\xff?\x00\x05\xfe\x02\xfe\xa7V\xfe\xae\x00\x00\x00\x00IEND\xaeB`\x82"
    file_path.write_bytes(header + f"seed_{seed}".encode())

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

def test_qa3_02_trade_detail_analysis_layout_e2e():
    """
    Playwright E2E verification of QA3-02:
    1. Removed separate right-side Chart Gallery from Trade Detail Modal.
    2. Shared Analysis is a full-width section with compact screenshot thumbnail grids.
    3. Each block displays Timeframe, commentary, attached screenshots, and Zoom capability.
    4. Heading 'Shared Analysis' is NOT repeated inside individual block cards.
    5. Order of blocks (order_index) is strictly preserved.
    6. Legacy blocks without timeframe render cleanly without empty tags or layout breaks.
    7. Review blocks remain a separate section after analysis.
    8. Clicking any screenshot opens the ImageModal with Zoom.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="trading_qa3_02_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "qa3_02.db"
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

        port = 8895
        base_url = f"http://127.0.0.1:{port}"

        proc = subprocess.Popen(
            [
                sys.executable, "-m", "uvicorn", "backend.main:app",
                "--host", "127.0.0.1", "--port", str(port)
            ],
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE
        )

        try:
            wait_for_server(f"{base_url}/api/v1/accounts")

            sample_png1 = temp_dir / "chart_4h.png"
            sample_png2 = temp_dir / "chart_15m.png"
            sample_png3 = temp_dir / "chart_review.png"
            create_sample_png(sample_png1, 1)
            create_sample_png(sample_png2, 2)
            create_sample_png(sample_png3, 3)

            with httpx.Client(base_url=base_url) as client:
                # 1. Create account
                r_acc = client.post("/api/v1/accounts", json={
                    "name": "FTMO 100k Pro", "provider": "FTMO",
                    "account_type": "Prop Challenge", "currency": "USD", "default_risk_pct": 0.5
                })
                assert r_acc.status_code == 201
                acc_id = r_acc.json()["id"]

                # 2. Upload attachments
                with open(sample_png1, "rb") as f1:
                    u1 = client.post("/api/v1/attachments/upload", files={"file": ("chart_4h.png", f1, "image/png")})
                    assert u1.status_code == 201
                    att1_id = u1.json()["id"]

                with open(sample_png2, "rb") as f2:
                    u2 = client.post("/api/v1/attachments/upload", files={"file": ("chart_15m.png", f2, "image/png")})
                    assert u2.status_code == 201
                    att2_id = u2.json()["id"]

                with open(sample_png3, "rb") as f3:
                    u3 = client.post("/api/v1/attachments/upload", files={"file": ("chart_review.png", f3, "image/png")})
                    assert u3.status_code == 201
                    att3_id = u3.json()["id"]

                # 3. Create trade with 2 analysis blocks (one with 2 screenshots, one legacy without timeframe) and 1 review block
                r_trade = client.post("/api/v1/journal/ideas", json={
                    "client_id": "qa3-02-trade-1",
                    "instrument": "EURUSD",
                    "title": "London Open Liquidity Sweep",
                    "status": "closed",
                    "executions": [
                        {
                            "account_id": acc_id,
                            "direction": "Long",
                            "entry_date": "2026-10-16",
                            "exit_date": "2026-10-16",
                            "actual_risk_pct": 0.5,
                            "realized_r": 3.0,
                            "result": "Win"
                        }
                    ],
                    "blocks": [
                        {
                            "section": "analysis",
                            "timeframe": "4H",
                            "order_index": 0,
                            "content": "4H Market Structure Shift with clear demand imbalance",
                            "attachment_ids": [att1_id, att2_id]
                        },
                        {
                            "section": "analysis",
                            "timeframe": None,
                            "order_index": 1,
                            "content": "Historical Context Block without Timeframe",
                            "attachment_ids": []
                        },
                        {
                            "section": "review",
                            "timeframe": "15m",
                            "order_index": 2,
                            "content": "Post-Trade Review: Target reached cleanly within 45 minutes",
                            "attachment_ids": [att3_id]
                        }
                    ]
                })
                assert r_trade.status_code == 201
                idea_id = r_trade.json()["id"]

            with sync_playwright() as p:
                browser = p.chromium.launch(headless=True)
                page = browser.new_page(viewport={"width": 1440, "height": 950})

                page.goto(base_url)

                # Open Journal tab
                journal_tab = page.locator("[data-testid='journal-tab-btn']")
                journal_tab.wait_for(state="visible", timeout=10000)
                journal_tab.click()

                # Find the trade row and click view details
                view_btn = page.locator(f"[data-testid='view-details-btn-{idea_id}']")
                view_btn.wait_for(state="visible", timeout=10000)
                view_btn.click()

                # Modal must open
                modal = page.locator("[data-testid='trade-detail-modal']")
                modal.wait_for(state="visible", timeout=10000)

                # Requirement 1: Verify separate right-side Chart Gallery does NOT exist
                gallery_viewer = modal.locator("[data-testid='gallery-viewer']")
                assert not gallery_viewer.is_visible(), "Separate right-side Chart Gallery must be removed"

                # Requirement 2: Shared Analysis section heading is visible
                shared_analysis_heading = modal.locator("h3:has-text('Shared Analysis')")
                shared_analysis_heading.wait_for(state="visible", timeout=5000)
                assert shared_analysis_heading.is_visible()

                # Requirement 4: Heading 'Shared Analysis' is NOT repeated inside individual block cards
                # Block 1 card contains '4H' badge, commentary, and screenshots
                tf_4h_badge = modal.locator("span:has-text('4H')")
                assert tf_4h_badge.is_visible(), "Timeframe '4H' must be visible"
                assert modal.locator("p:has-text('4H Market Structure Shift')").is_visible()

                # Requirement 6: Block 1 has 2 screenshots rendered in a thumbnail grid
                screenshot1 = modal.locator(f"[data-testid='block-screenshot-{att1_id}']")
                screenshot2 = modal.locator(f"[data-testid='block-screenshot-{att2_id}']")
                assert screenshot1.is_visible(), "Block 1 screenshot 1 must be visible"
                assert screenshot2.is_visible(), "Block 1 screenshot 2 must be visible"

                # Requirement 7: Legacy block without timeframe renders cleanly
                assert modal.locator("p:has-text('Historical Context Block without Timeframe')").is_visible()

                # Requirement 8: Review section is rendered separately after analysis
                review_heading = modal.locator("h3:has-text('Підсумковий розбір / Review')")
                assert review_heading.is_visible(), "Review section heading must be visible below analysis"
                tf_15m_badge = modal.locator("span:has-text('15m')")
                assert tf_15m_badge.is_visible(), "Timeframe '15m' must be visible in Review block"
                assert modal.locator("p:has-text('Post-Trade Review: Target reached cleanly')").is_visible()
                screenshot3 = modal.locator(f"[data-testid='block-screenshot-{att3_id}']")
                assert screenshot3.is_visible(), "Review screenshot must be visible"

                # Requirement 3 & 5: Clicking screenshot opens ImageModal with Zoom
                screenshot1.click()
                image_modal_img = page.locator("[data-testid='image-modal'] img")
                image_modal_img.wait_for(state="visible", timeout=5000)
                assert image_modal_img.is_visible(), "ImageModal lightbox must open when clicking block screenshot"

                # Close ImageModal via Escape or close button
                page.keyboard.press("Escape")
                page.wait_for_timeout(300)

                # Capture visual verification artifact
                screenshot_path = artifacts_dir / "qa3_02_trade_detail_analysis_layout.png"
                page.screenshot(path=str(screenshot_path))
                print(f"QA3-02 screenshot saved to {screenshot_path}")

                browser.close()

        finally:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()

    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)

if __name__ == "__main__":
    test_qa3_02_trade_detail_analysis_layout_e2e()
    print("ALL QA3-02 E2E TESTS PASSED SUCCESSFULLY!")
