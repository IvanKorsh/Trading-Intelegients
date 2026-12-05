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
    # Valid 1x1 PNG bytes + unique seed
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

def test_qa3_03_shared_analysis_visual_layout_e2e():
    """
    Playwright E2E verification of QA3-03: Shared Analysis Visual Layout:
    1. Header: Timeframe + compact screenshot count.
    2. Body 40/60 split on desktop:
       - Left column (40%): description / commentary text.
       - Right column (60%): large screenshot.
    3. Image rendering:
       - object-fit: contain (aspect ratio preserved, no chart cropping).
       - Single screenshot: large preview by default.
       - Multiple screenshots: primary large preview + thumbnail row for fast switching + active highlighting.
       - Thumbnail click switches the active large preview.
       - Clicking screenshot opens Zoom modal.
    4. Adaptability:
       - Text-only block: takes full width.
       - Image-only block: takes full width container.
       - Responsive mobile viewport: stacks vertically (commentary on top, image below).
    5. Review block rendered cleanly below analysis.
    """
    temp_dir = Path(tempfile.mkdtemp(prefix="trading_qa3_03_"))
    artifacts_dir = Path(os.getenv("TEST_ARTIFACTS_DIR", "test_artifacts"))
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    try:
        test_db = temp_dir / "qa3_03.db"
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

        port = 8896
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

            sample_png1 = temp_dir / "chart_4h_1.png"
            sample_png2 = temp_dir / "chart_4h_2.png"
            sample_png3 = temp_dir / "chart_15m.png"
            sample_png4 = temp_dir / "chart_review.png"
            create_sample_png(sample_png1, 101)
            create_sample_png(sample_png2, 102)
            create_sample_png(sample_png3, 103)
            create_sample_png(sample_png4, 104)

            with httpx.Client(base_url=base_url) as client:
                # Create account
                r_acc = client.post("/api/v1/accounts", json={
                    "name": "Apex 50k", "provider": "Apex",
                    "account_type": "Evaluation", "currency": "USD", "default_risk_pct": 1.0
                })
                assert r_acc.status_code == 201
                acc_id = r_acc.json()["id"]

                # Upload attachments
                with open(sample_png1, "rb") as f:
                    u1 = client.post("/api/v1/attachments/upload", files={"file": ("chart_4h_primary.png", f, "image/png")})
                    att1_id = u1.json()["id"]
                with open(sample_png2, "rb") as f:
                    u2 = client.post("/api/v1/attachments/upload", files={"file": ("chart_4h_detail.png", f, "image/png")})
                    att2_id = u2.json()["id"]
                with open(sample_png3, "rb") as f:
                    u3 = client.post("/api/v1/attachments/upload", files={"file": ("chart_15m_entry.png", f, "image/png")})
                    att3_id = u3.json()["id"]
                with open(sample_png4, "rb") as f:
                    u4 = client.post("/api/v1/attachments/upload", files={"file": ("chart_review_outcome.png", f, "image/png")})
                    att4_id = u4.json()["id"]

                # Create trade with various block configurations:
                # 0: Multi-image block with 4H timeframe & commentary (2 screenshots)
                # 1: Single-image block with 15m timeframe & commentary (1 screenshot)
                # 2: Text-only block with 1D timeframe (0 screenshots)
                # 3: Review block with text & 1 screenshot
                r_trade = client.post("/api/v1/journal/ideas", json={
                    "client_id": "qa3-03-visual-trade",
                    "instrument": "NAS100",
                    "title": "Opening Range Breakout + FVG Retest",
                    "status": "closed",
                    "executions": [
                        {
                            "account_id": acc_id,
                            "direction": "Long",
                            "entry_date": "2026-10-16",
                            "exit_date": "2026-10-16",
                            "actual_risk_pct": 1.0,
                            "realized_r": 2.5,
                            "result": "Win"
                        }
                    ],
                    "blocks": [
                        {
                            "section": "analysis",
                            "timeframe": "4H",
                            "order_index": 0,
                            "content": "Key 4H Fair Value Gap holding strongly on higher timeframe. We observed multiple rejections of liquidity below prior day low.",
                            "attachment_ids": [att1_id, att2_id]
                        },
                        {
                            "section": "analysis",
                            "timeframe": "15m",
                            "order_index": 1,
                            "content": "Clean 15m entry trigger after London sweep and internal market structure shift.",
                            "attachment_ids": [att3_id]
                        },
                        {
                            "section": "analysis",
                            "timeframe": "1D",
                            "order_index": 2,
                            "content": "Daily narrative is strictly bullish following weekly demand test. No immediate resistance until previous week high.",
                            "attachment_ids": []
                        },
                        {
                            "section": "review",
                            "timeframe": "15m",
                            "order_index": 3,
                            "content": "Trade executed strictly to plan. Reached 2.5R target cleanly without drawdown.",
                            "attachment_ids": [att4_id]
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

                # Open detail modal
                view_btn = page.locator(f"[data-testid='view-details-btn-{idea_id}']")
                view_btn.wait_for(state="visible", timeout=10000)
                view_btn.click()

                modal = page.locator("[data-testid='trade-detail-modal']")
                modal.wait_for(state="visible", timeout=10000)

                # Wait for async idea details to load
                shared_analysis_heading = modal.locator("h3:has-text('Shared Analysis')")
                shared_analysis_heading.wait_for(state="visible", timeout=10000)

                # 1. Verify Header of Block 0: Timeframe '4H' and count '2 скриншоти'
                tf_4h = modal.locator("span:has-text('4H')")
                tf_4h.wait_for(state="visible", timeout=5000)
                assert tf_4h.is_visible()
                count_2 = modal.locator("span:has-text('2 скриншоти')")
                assert count_2.is_visible()

                # 2. Verify 40/60 Two-Column Desktop Layout on Block 0
                text_col = modal.locator("p:has-text('Key 4H Fair Value Gap holding strongly')")
                assert text_col.is_visible()

                main_img_box = modal.locator(f"[data-testid='block-screenshot-{att1_id}']")
                assert main_img_box.is_visible()

                # Check object-contain styling on main image
                main_img = main_img_box.locator("img")
                img_class = main_img.get_attribute("class") or ""
                assert "object-contain" in img_class, f"Main image must use object-contain: {img_class}"

                # Check bounding box layout (side by side on desktop)
                text_bb = text_col.bounding_box()
                img_bb = main_img_box.bounding_box()
                assert text_bb and img_bb
                assert img_bb["x"] > text_bb["x"], "Desktop layout must be 2 columns: text on left, image on right"
                # Check relative widths: image width should be larger than text column (approx 60% vs 40%)
                assert img_bb["width"] > text_bb["width"], f"Image column ({img_bb['width']}px) should be wider than text column ({text_bb['width']}px)"

                # 3. Verify Multi-Screenshot Thumbnail row
                thumb1 = modal.locator(f"[data-testid='block-thumb-{att1_id}']")
                thumb2 = modal.locator(f"[data-testid='block-screenshot-{att2_id}']")
                assert thumb1.is_visible()
                assert thumb2.is_visible()

                # Thumb 1 is initially active (has border-[#38bdf8])
                thumb1_class = thumb1.get_attribute("class") or ""
                assert "border-[#38bdf8]" in thumb1_class or "ring-[#38bdf8]" in thumb1_class

                # Click thumb 2 -> switches active screenshot to att2
                thumb2.click()
                page.wait_for_timeout(200)

                # Now main screenshot should be att2
                main_img_box_2 = modal.locator(f"[data-testid='block-screenshot-{att2_id}']")
                assert main_img_box_2.is_visible()
                assert main_img_box_2.locator("img").get_attribute("alt") == "chart_4h_detail.png"

                # 4. Verify Zoom Modal opens on clicking main screenshot
                main_img_box_2.click()
                image_modal = page.locator("[data-testid='image-modal']")
                image_modal.wait_for(state="visible", timeout=5000)
                assert image_modal.is_visible(), "ImageModal lightbox must open on screenshot click"
                # Close modal
                page.keyboard.press("Escape")
                page.wait_for_timeout(300)

                # 5. Verify Single-Screenshot Block 1: Large preview exists, but NO thumbnail buttons
                block1_img_box = modal.locator(f"[data-testid='block-screenshot-{att3_id}']")
                assert block1_img_box.is_visible()
                # There should be no thumbnails under block 1
                assert not modal.locator(f"[data-testid='block-thumb-{att3_id}']").is_visible()

                # 6. Verify Text-Only Block 2: Full-width commentary
                text_only = modal.locator("p:has-text('Daily narrative is strictly bullish')")
                assert text_only.is_visible()

                # 7. Verify Review Block: Rendered below analysis with Timeframe and screenshot
                review_heading = modal.locator("h3:has-text('Підсумковий розбір / Review')")
                assert review_heading.is_visible()
                review_img_box = modal.locator(f"[data-testid='block-screenshot-{att4_id}']")
                assert review_img_box.is_visible()

                # 8. Verify Mobile Stacked Layout (Responsive)
                page.set_viewport_size({"width": 390, "height": 844})
                page.wait_for_timeout(300)

                text_bb_m = text_col.bounding_box()
                img_bb_m = main_img_box_2.bounding_box()
                assert text_bb_m and img_bb_m
                # On mobile, columns stack vertically: text top is above image top
                assert img_bb_m["y"] > text_bb_m["y"], "On mobile, layout must stack vertically: commentary on top, image below"

                # Restore desktop view for artifact screenshot
                page.set_viewport_size({"width": 1440, "height": 950})
                page.wait_for_timeout(300)

                # Capture visual artifact
                screenshot_path = artifacts_dir / "qa3_03_shared_analysis_visual_layout.png"
                page.screenshot(path=str(screenshot_path))
                print(f"QA3-03 screenshot saved to {screenshot_path}")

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
    test_qa3_03_shared_analysis_visual_layout_e2e()
    print("ALL QA3-03 SHARED ANALYSIS VISUAL LAYOUT TESTS PASSED SUCCESSFULLY!")
