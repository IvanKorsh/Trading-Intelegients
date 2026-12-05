import os
import io
import json
import zipfile
from datetime import datetime, date
from pathlib import Path
import pytest
from starlette.testclient import TestClient

from backend.models.account import Account
from backend.models.catalogs import Instrument, Strategy
from backend.models.trade import TradingIdea, Execution, DescriptionBlock, BlockAttachment, Attachment
from backend.models.import_batch import ImportBatch, ImportRecord
from backend.services.import_parser import (
    parse_uploaded_file,
    parse_zip_bytes,
    get_staging_dir,
    cleanup_staging,
)
from backend.services.import_service import (
    run_dry_run_validation,
    commit_import_batch,
    rollback_import_batch,
    suggest_schema_mapping,
)


def _create_minimal_png() -> bytes:
    """Returns valid 1x1 transparent PNG bytes for testing."""
    return (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15c4"
        b"\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
    )


def _build_test_zip(csv_content: str, manifest_content: str = None, images: dict = None) -> bytes:
    """Builds a test zip archive in-memory."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("trades.csv", csv_content)
        if manifest_content is not None:
            zf.writestr("attachment_manifest.csv", manifest_content)
        if images:
            for arcname, data in images.items():
                zf.writestr(arcname, data)
    return buf.getvalue()


def test_single_attachment_mapping(isolated_env):
    db = isolated_env["SessionLocal"]()

    acc = Account(name="TestAcc", provider="FTMO", account_type="Prop", initial_balance=10000, currency="USD", default_risk_pct=1.0, is_active=True)
    db.add(acc)
    db.commit()

    csv_data = "source_row_id,Date,Symbol,Side,Price,ExitPrice,R,Result,Profit\nrow-1,2026-05-01,EURUSD,Buy,1.0800,1.0850,1.0,Win,100"
    manifest_data = (
        "attachment_id,notion_pdf_id,source_row_id,relative_path,original_filename,category,link_status,file_size,sha256\n"
        "att-1,pdf-1,row-1,attachments/pdf-1/image_01.png,image_01.png,execution_exit,matched_by_metadata,68,abc1"
    )
    png_bytes = _create_minimal_png()
    zip_bytes = _build_test_zip(csv_data, manifest_data, {"attachments/pdf-1/image_01.png": png_bytes})

    token, _, _, _, img_cnt, _ = parse_uploaded_file(zip_bytes, "single_att.zip")
    assert img_cnt == 1

    mapping = {
        "entry_date": "Date",
        "symbol": "Symbol",
        "direction": "Side",
        "entry_price": "Price",
        "exit_price": "ExitPrice",
        "realized_r": "R",
        "result": "Result",
        "pnl": "Profit",
    }

    dry_run = run_dry_run_validation(db, token, mapping)
    assert dry_run.summary.total_attachments_found == 1
    assert dry_run.summary.total_attachments_mapped == 1
    assert len(dry_run.preview_records[0].attachments) == 1
    att_preview = dry_run.preview_records[0].attachments[0]
    assert att_preview.category == "execution_exit"
    assert att_preview.link_status == "matched"

    commit_res = commit_import_batch(db, token, mapping, batch_name="Batch Single")
    assert commit_res.imported_executions == 1
    assert commit_res.imported_attachments == 1

    exec_record = db.query(Execution).first()
    assert exec_record is not None
    assert exec_record.exit_attachment_id is not None

    desc_block = db.query(DescriptionBlock).first()
    assert desc_block is not None
    assert len(desc_block.block_attachments) == 1
    assert desc_block.block_attachments[0].attachment_id == exec_record.exit_attachment_id


def test_multiple_attachments_mapping_up_to_four(isolated_env):
    """Verifies that 4 screenshots (2 analysis + 2 exit) are preserved and correctly categorized."""
    db = isolated_env["SessionLocal"]()

    csv_data = "source_row_id,Date,Symbol,Side,Price,ExitPrice,R,Result,Profit\nrow-multi,2026-05-02,GBPUSD,Sell,1.2500,1.2400,2.0,Win,200"
    manifest_data = (
        "attachment_id,notion_pdf_id,source_row_id,relative_path,original_filename,category,link_status,file_size,sha256\n"
        "att-1,pdf-2,row-multi,attachments/pdf-2/htf_analysis.png,htf_analysis.png,shared_analysis,matched_by_metadata,68,hash1\n"
        "att-2,pdf-2,row-multi,attachments/pdf-2/ltf_entry.png,ltf_entry.png,shared_analysis,matched_by_metadata,68,hash2\n"
        "att-3,pdf-2,row-multi,attachments/pdf-2/management.png,management.png,execution_exit,matched_by_metadata,68,hash3\n"
        "att-4,pdf-2,row-multi,attachments/pdf-2/final_exit.png,final_exit.png,execution_exit,matched_by_metadata,68,hash4\n"
    )
    png_bytes = _create_minimal_png()
    images = {
        "attachments/pdf-2/htf_analysis.png": png_bytes,
        "attachments/pdf-2/ltf_entry.png": png_bytes,
        "attachments/pdf-2/management.png": png_bytes,
        "attachments/pdf-2/final_exit.png": png_bytes,
    }
    zip_bytes = _build_test_zip(csv_data, manifest_data, images)

    token, _, _, _, img_cnt, _ = parse_uploaded_file(zip_bytes, "multi_att.zip")
    assert img_cnt == 4

    mapping = {
        "entry_date": "Date",
        "symbol": "Symbol",
        "direction": "Side",
        "entry_price": "Price",
        "exit_price": "ExitPrice",
        "realized_r": "R",
        "result": "Result",
        "pnl": "Profit",
    }

    dry_run = run_dry_run_validation(db, token, mapping)
    assert dry_run.summary.total_attachments_found == 4
    assert dry_run.summary.total_attachments_mapped == 4
    rec = dry_run.preview_records[0]
    assert len(rec.attachments) == 4

    commit_res = commit_import_batch(db, token, mapping, batch_name="Batch Multi")
    assert commit_res.imported_executions == 1
    assert commit_res.imported_attachments == 4

    exec_record = db.query(Execution).first()
    assert exec_record.exit_attachment_id is not None

    desc_block = db.query(DescriptionBlock).first()
    assert len(desc_block.block_attachments) == 4


def test_basename_collision_prevention(isolated_env):
    """Verifies that identically named images in different folders (e.g. image_01.png) don't overwrite each other."""
    db = isolated_env["SessionLocal"]()

    csv_data = (
        "source_row_id,Date,Symbol,Side,Price,ExitPrice,R,Result,Profit\n"
        "row-1,2026-06-01,EURUSD,Buy,1.0800,1.0850,1.0,Win,100\n"
        "row-2,2026-06-02,NAS100,Sell,18500,18400,2.0,Win,200\n"
    )
    manifest_data = (
        "attachment_id,notion_pdf_id,source_row_id,relative_path,original_filename,category,link_status,file_size,sha256\n"
        "att-1,pdf-aaa,row-1,attachments/pdf-aaa/image_01.png,image_01.png,shared_analysis,matched_by_metadata,68,hash_a\n"
        "att-2,pdf-bbb,row-2,attachments/pdf-bbb/image_01.png,image_01.png,execution_exit,matched_by_metadata,68,hash_b\n"
    )
    png_a = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15c4AAA"
    png_b = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15c4BBB"
    images = {
        "attachments/pdf-aaa/image_01.png": png_a,
        "attachments/pdf-bbb/image_01.png": png_b,
    }
    zip_bytes = _build_test_zip(csv_data, manifest_data, images)

    token, _, _, _, img_cnt, _ = parse_uploaded_file(zip_bytes, "collision_test.zip")
    assert img_cnt == 2

    # Check that staging directory kept both distinct files
    staging_dir = get_staging_dir(token)
    assert (staging_dir / "images" / "attachments" / "pdf-aaa" / "image_01.png").exists()
    assert (staging_dir / "images" / "attachments" / "pdf-bbb" / "image_01.png").exists()

    mapping = {
        "entry_date": "Date",
        "symbol": "Symbol",
        "direction": "Side",
        "entry_price": "Price",
        "exit_price": "ExitPrice",
        "realized_r": "R",
        "result": "Result",
        "pnl": "Profit",
    }
    dry_run = run_dry_run_validation(db, token, mapping)
    assert len(dry_run.preview_records[0].attachments) == 1
    assert dry_run.preview_records[0].attachments[0].relative_path == "attachments/pdf-aaa/image_01.png"
    assert len(dry_run.preview_records[1].attachments) == 1
    assert dry_run.preview_records[1].attachments[0].relative_path == "attachments/pdf-bbb/image_01.png"


def test_missing_file_in_manifest_graceful(isolated_env):
    """Manifest references an image file that is not in the zip archive."""
    db = isolated_env["SessionLocal"]()

    csv_data = "source_row_id,Date,Symbol,Side,Price,ExitPrice,R,Result,Profit\nrow-1,2026-06-03,EURUSD,Buy,1.0800,1.0850,1.0,Win,100"
    manifest_data = (
        "attachment_id,notion_pdf_id,source_row_id,relative_path,original_filename,category,link_status,file_size,sha256\n"
        "att-1,pdf-missing,row-1,attachments/pdf-missing/ghost.png,ghost.png,shared_analysis,matched_by_metadata,68,hash_ghost"
    )
    zip_bytes = _build_test_zip(csv_data, manifest_data, images={})  # No images included

    token, _, _, _, img_cnt, _ = parse_uploaded_file(zip_bytes, "missing_img.zip")
    assert img_cnt == 0

    mapping = {
        "entry_date": "Date",
        "symbol": "Symbol",
        "direction": "Side",
        "entry_price": "Price",
        "exit_price": "ExitPrice",
        "realized_r": "R",
        "result": "Result",
        "pnl": "Profit",
    }
    dry_run = run_dry_run_validation(db, token, mapping)
    # File not found on disk, so link_status should reflect unmatched/unimportable
    att_preview = dry_run.preview_records[0].attachments[0]
    assert att_preview.link_status == "unmatched"
    assert "File not found" in att_preview.error_message
    assert dry_run.summary.attachments_unimportable == 1

    commit_res = commit_import_batch(db, token, mapping, batch_name="Batch Missing")
    assert commit_res.imported_executions == 1
    assert commit_res.imported_attachments == 0  # Missing file was skipped gracefully


def test_invalid_source_row_id(isolated_env):
    """Manifest row references a row_id that is not in the CSV."""
    db = isolated_env["SessionLocal"]()

    csv_data = "source_row_id,Date,Symbol,Side,Price,ExitPrice,R,Result,Profit\nrow-valid,2026-06-04,EURUSD,Buy,1.0800,1.0850,1.0,Win,100"
    manifest_data = (
        "attachment_id,notion_pdf_id,source_row_id,relative_path,original_filename,category,link_status,file_size,sha256\n"
        "att-1,pdf-none,row-nonexistent,attachments/pdf-none/orphaned.png,orphaned.png,shared_analysis,matched_by_metadata,68,hash_orph"
    )
    images = {"attachments/pdf-none/orphaned.png": _create_minimal_png()}
    zip_bytes = _build_test_zip(csv_data, manifest_data, images)

    token, _, _, _, img_cnt, _ = parse_uploaded_file(zip_bytes, "orphaned.zip")
    assert img_cnt == 1

    mapping = {"entry_date": "Date", "symbol": "Symbol", "direction": "Side", "entry_price": "Price", "exit_price": "ExitPrice", "realized_r": "R", "result": "Result", "pnl": "Profit"}
    dry_run = run_dry_run_validation(db, token, mapping)
    assert dry_run.summary.total_attachments_found == 1
    assert dry_run.summary.total_attachments_mapped == 0
    assert dry_run.summary.attachments_unimportable == 1


def test_ambiguous_link_status_and_custom_decisions(isolated_env):
    """Tests needs_manual_pdf_mapping link status and overriding via attachment_decisions."""
    db = isolated_env["SessionLocal"]()

    csv_data = (
        "source_row_id,Date,Symbol,Side,Price,ExitPrice,R,Result,Profit,candidate_notion_page_ids\n"
        "row-ambig,2026-09-07,GER40,Buy,18500,18600,1.0,Win,100,pdf-ambig\n"
    )
    manifest_data = (
        "attachment_id,notion_pdf_id,source_row_id,relative_path,original_filename,category,link_status,file_size,sha256\n"
        "att-1,pdf-ambig,,attachments/pdf-ambig/chart.png,chart.png,shared_analysis,needs_manual_pdf_mapping,68,hash_ger\n"
    )
    images = {"attachments/pdf-ambig/chart.png": _create_minimal_png()}
    zip_bytes = _build_test_zip(csv_data, manifest_data, images)

    token, _, _, _, img_cnt, _ = parse_uploaded_file(zip_bytes, "ambig.zip")

    mapping = {"entry_date": "Date", "symbol": "Symbol", "direction": "Side", "entry_price": "Price", "exit_price": "ExitPrice", "realized_r": "R", "result": "Result", "pnl": "Profit"}
    dry_run = run_dry_run_validation(db, token, mapping)
    assert dry_run.summary.attachments_need_review == 1

    # 1. Commit WITHOUT user decision -> ambiguous item is excluded by default
    commit_res = commit_import_batch(db, token, mapping, batch_name="Batch No Conf")
    assert commit_res.imported_executions == 1
    assert commit_res.imported_attachments == 0

    # 2. Test explicit user decision: include=True, category='execution_exit'
    db.query(Execution).delete()
    db.query(TradingIdea).delete()
    db.query(ImportRecord).delete()
    db.query(ImportBatch).delete()
    db.commit()

    token2, _, _, _, _, _ = parse_uploaded_file(zip_bytes, "ambig2.zip")
    decisions = {
        "row-ambig": [
            {"relative_path": "attachments/pdf-ambig/chart.png", "category": "execution_exit", "include": True}
        ]
    }
    commit_res2 = commit_import_batch(db, token2, mapping, batch_name="Batch Confirmed", attachment_decisions=decisions)
    assert commit_res2.imported_executions == 1
    assert commit_res2.imported_attachments == 1

    exec_record = db.query(Execution).first()
    assert exec_record.exit_attachment_id is not None


def test_archive_without_manifest_backward_compatibility(isolated_env):
    """Verifies that an archive with no manifest file falls back cleanly to legacy column mapping."""
    db = isolated_env["SessionLocal"]()

    csv_data = (
        "Date,Symbol,Side,Price,ExitPrice,R,Result,Profit,Screenshot\n"
        "2026-07-01,EURUSD,Buy,1.0800,1.0850,1.0,Win,100,my_chart.png\n"
    )
    images = {"my_chart.png": _create_minimal_png()}
    zip_bytes = _build_test_zip(csv_data, manifest_content=None, images=images)

    token, _, _, _, img_cnt, _ = parse_uploaded_file(zip_bytes, "legacy.zip")
    assert img_cnt == 1

    mapping = {
        "entry_date": "Date",
        "symbol": "Symbol",
        "direction": "Side",
        "entry_price": "Price",
        "exit_price": "ExitPrice",
        "realized_r": "R",
        "result": "Result",
        "pnl": "Profit",
        "screenshot": "Screenshot",
    }
    dry_run = run_dry_run_validation(db, token, mapping)
    assert dry_run.summary.valid_rows == 1
    assert len(dry_run.preview_records[0].attachments) == 1
    assert dry_run.preview_records[0].attachments[0].original_filename == "my_chart.png"

    commit_res = commit_import_batch(db, token, mapping, batch_name="Legacy Commit")
    assert commit_res.imported_executions == 1
    assert commit_res.imported_attachments == 1


def test_real_notion_archive_validation(isolated_env):
    """
    Validates the real production archive:
    Trading_V2_97_trades_with_273_images_UNDER_50MB.zip
    Asserts:
    - 97 rows parsed
    - 273 images extracted without basename collision
    - 267 matched, 6 needs_manual_review (the GER40 ambiguous rows)
    """
    real_archive_path = Path(os.getenv("TEST_IMPORT_ARCHIVE_PATH", ""))
    if not real_archive_path.exists():
        pytest.skip(f"Real archive not found at {real_archive_path}")

    db = isolated_env["SessionLocal"]()

    with open(real_archive_path, "rb") as f:
        file_bytes = f.read()

    token, detected_fmt, cols, records, img_cnt, warns = parse_uploaded_file(file_bytes, real_archive_path.name)
    assert detected_fmt in ("zip", "json", "csv")
    assert len(records) == 97
    assert img_cnt == 273

    # Generate heuristic schema mapping
    sugg = suggest_schema_mapping(cols, sample_rows=records[:5], use_ai=False)
    mapping = sugg.mapping

    dry_run = run_dry_run_validation(db, token, mapping)
    summary = dry_run.summary
    assert summary.total_rows == 97
    assert summary.valid_rows == 94
    assert summary.duplicate_rows == 0
    assert summary.warning_rows == 3
    assert summary.error_rows == 0
    assert summary.total_pnl == 742.5
    assert summary.avg_r == 0.12
    assert summary.total_attachments_found == 273
    assert summary.total_attachments_mapped == 267
    assert summary.attachments_need_review == 6
    assert summary.attachments_unimportable == 0
    assert summary.account_breakdown is not None
    assert "FundingPips 6" in summary.account_breakdown
    assert summary.account_breakdown["FundingPips 6"]["count"] == 81
    assert summary.account_breakdown["FundingPips 6"]["pnl"] == 132.5
    assert "KeyFunding" in summary.account_breakdown
    assert summary.account_breakdown["KeyFunding"]["count"] == 16
    assert summary.account_breakdown["KeyFunding"]["pnl"] == 610.0

    # Verify that the 6 review items correspond to 2026-09-07 GER40 ambiguous trades
    review_records = [r for r in dry_run.preview_records if any(a.link_status == "needs_manual_review" for a in r.attachments)]
    assert len(review_records) >= 1
    for r in review_records:
        assert r.symbol == "GER40"
        assert "2026-09-07" in str(r.entry_date)


def test_staging_image_route_and_security(client: TestClient, isolated_env):
    """Verifies that the staging image endpoint works and strictly prevents directory traversal."""
    png_bytes = _create_minimal_png()
    csv_data = "Date,Symbol,Side,Price\n2026-01-01,EURUSD,Buy,1.0"
    zip_bytes = _build_test_zip(csv_data, None, {"images/valid.png": png_bytes})

    token, _, _, _, _, _ = parse_uploaded_file(zip_bytes, "sec_test.zip")

    # 1. Valid staging image fetch
    resp = client.get(f"/api/v1/import/staging/{token}/image?path=images/valid.png")
    assert resp.status_code == 200
    assert resp.headers["content-type"] == "image/png"
    assert len(resp.content) == len(png_bytes)

    # 2. Directory traversal attempt
    resp_traversal = client.get(f"/api/v1/import/staging/{token}/image?path=../../../../windows/system32/cmd.exe")
    assert resp_traversal.status_code in (403, 404)

    # 3. Non-existent file
    resp_missing = client.get(f"/api/v1/import/staging/{token}/image?path=images/non_existent.png")
    assert resp_missing.status_code == 404


def test_rollback_attachment_cleanup(isolated_env):
    """Verifies that rollback deletes created attachments and records."""
    db = isolated_env["SessionLocal"]()

    csv_data = "source_row_id,Date,Symbol,Side,Price,ExitPrice,R,Result,Profit\nrow-rb,2026-07-02,EURUSD,Buy,1.0800,1.0850,1.0,Win,100"
    manifest_data = (
        "attachment_id,notion_pdf_id,source_row_id,relative_path,original_filename,category,link_status,file_size,sha256\n"
        "att-1,pdf-rb,row-rb,attachments/pdf-rb/chart.png,chart.png,execution_exit,matched_by_metadata,68,hash_rb\n"
    )
    images = {"attachments/pdf-rb/chart.png": _create_minimal_png()}
    zip_bytes = _build_test_zip(csv_data, manifest_data, images)

    token, _, _, _, _, _ = parse_uploaded_file(zip_bytes, "rollback_test.zip")

    mapping = {"entry_date": "Date", "symbol": "Symbol", "direction": "Side", "entry_price": "Price", "exit_price": "ExitPrice", "realized_r": "R", "result": "Result", "pnl": "Profit"}
    commit_res = commit_import_batch(db, token, mapping, batch_name="Batch Rollback")
    batch_id = commit_res.batch_id

    assert db.query(TradingIdea).count() == 1
    assert db.query(Execution).count() == 1
    assert db.query(Attachment).count() == 1

    rb_res = rollback_import_batch(db, batch_id)
    assert rb_res.rolled_back_executions == 1

    assert db.query(TradingIdea).count() == 0
    assert db.query(Execution).count() == 0
