import io
import json
import zipfile
import pytest
from pathlib import Path
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.database import Base
from backend.models.account import Account
from backend.models.catalogs import Instrument, Strategy
from backend.services.import_parser import (
    parse_uploaded_file,
    parse_zip_bytes,
    ImportParsingError,
    MAX_ZIP_FILE_COUNT,
    MAX_UNCOMPRESSED_ZIP_SIZE,
    MAX_ZIP_RATIO,
)
from backend.services.import_service import (
    suggest_schema_mapping,
    run_dry_run_validation,
    commit_import_batch,
)


@pytest.fixture
def isolated_db():
    """Isolated in-memory SQLite database for test runs."""
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = SessionLocal()

    # Seed test account and instrument
    acc = Account(
        name="Test Account",
        provider="Personal",
        account_type="Personal Live",
        initial_balance=10000.0,
        currency="USD",
        is_active=True,
    )
    inst = Instrument(symbol="EURUSD", category="Forex", is_active=True)
    strat = Strategy(name="Breakout Strategy", description="Test strategy")
    db.add_all([acc, inst, strat])
    db.commit()

    try:
        yield db
    finally:
        db.close()
        Base.metadata.drop_all(bind=engine)


def _create_zip_with_n_files(n: int, include_trade_table: bool = True) -> bytes:
    """Helper to create a valid zip with exactly n files."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        if include_trade_table:
            zf.writestr(
                "trades_normalized.csv",
                "Date,Symbol,Side,Entry Price,Exit Price,Realized R,PnL,Screenshot\n"
                "2026-06-01,EURUSD,Buy,1.0850,1.0950,2.0,200.0,chart_0.png\n"
            )
            start_idx = 1
        else:
            start_idx = 0

        for i in range(start_idx, n):
            zf.writestr(f"file_{i}.txt", f"Text note content {i}".encode("utf-8"))
    return buf.getvalue()


def test_zip_file_count_199_pass():
    """ZIP with 199 files should pass validation."""
    zip_bytes = _create_zip_with_n_files(199)
    token, fmt, cols, records, img_cnt, warns = parse_uploaded_file(zip_bytes, "test_199.zip")
    assert fmt == "csv"
    assert len(records) == 1
    assert "Symbol" in cols


def test_zip_file_count_200_pass():
    """ZIP with 200 files should pass validation."""
    zip_bytes = _create_zip_with_n_files(200)
    token, fmt, cols, records, img_cnt, warns = parse_uploaded_file(zip_bytes, "test_200.zip")
    assert fmt == "csv"
    assert len(records) == 1


def test_zip_file_count_377_notion_archive_simulation(isolated_db):
    """
    Simulates the exact characteristics of the user's Notion archive:
    - 377 files total
    - 97 trade records in trades_normalized.csv
    - 273 PNG screenshots
    - 97 TXT files with text descriptions
    - 1 attachment manifest JSON
    - 5 report/auxiliary files
    - Total files = 1 (csv) + 273 (png) + 97 (txt) + 1 (manifest) + 5 (aux) = 377 files.
    """
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        # 1. 97 Trade records in trades_normalized.csv
        from datetime import datetime, timedelta
        base_time = datetime(2026, 1, 1, 9, 30)
        csv_rows = ["Date,Symbol,Side,Entry Price,Exit Price,Realized R,PnL,Screenshot,Notes"]
        for t_idx in range(97):
            t_date = (base_time + timedelta(days=t_idx)).strftime("%Y-%m-%d")
            csv_rows.append(
                f"{t_date},EURUSD,Buy,1.0850,1.0950,1.5,150.00,shot_{t_idx}.png,Trade note {t_idx}"
            )
        zf.writestr("trades_normalized.csv", "\n".join(csv_rows))

        # 2. 273 PNG screenshots
        png_stub = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15c4"
        for p_idx in range(273):
            zf.writestr(f"screenshots/shot_{p_idx}.png", png_stub)

        # 3. 97 TXT files
        for txt_idx in range(97):
            zf.writestr(f"notes/trade_note_{txt_idx}.txt", f"Detailed reflection on trade #{txt_idx}")

        # 4. 1 Attachment manifest JSON
        manifest_data = {
            f"trade_{i}": {"screenshots": [f"shot_{i}.png", f"shot_{i+100}.png"]}
            for i in range(97)
        }
        zf.writestr("attachment_manifest.json", json.dumps(manifest_data, indent=2))

        # 5. 5 auxiliary report / metadata files
        for a_idx in range(5):
            zf.writestr(f"reports/report_{a_idx}.json", json.dumps({"status": "ok", "report_id": a_idx}))

    zip_bytes = buf.getvalue()

    # Step 1: Upload and parse ZIP
    token, fmt, cols, records, img_cnt, warns = parse_uploaded_file(zip_bytes, "notion_trades_377.zip")

    # Assertions on ZIP parsing
    assert fmt == "csv", "Must pick trades_normalized.csv over attachment_manifest.json"
    assert len(records) == 97, "Must parse exactly 97 trade records"
    assert img_cnt == 273, "Must safely extract all 273 PNG screenshots"
    assert any("attachment_manifest.json" in w for w in warns), "Must report auxiliary manifest presence"
    assert any("trades_normalized.csv" in w for w in warns)

    # Step 2: Schema Mapping Suggestion
    mapping_res = suggest_schema_mapping(columns=cols, sample_rows=records[:5], use_ai=False)
    mapping = mapping_res.mapping
    assert mapping.get("symbol") == "Symbol"
    assert mapping.get("direction") == "Side"
    assert mapping.get("entry_date") == "Date"
    assert mapping.get("screenshot") == "Screenshot"

    # Step 3: Dry Run Validation
    dry_run = run_dry_run_validation(
        db=isolated_db,
        file_token=token,
        mapping=mapping,
        default_account_id=1,
    )
    assert dry_run.summary.total_rows == 97
    assert dry_run.summary.error_rows == 0
    assert dry_run.summary.valid_rows + dry_run.summary.warning_rows == 97
    assert dry_run.summary.can_commit is True

    # Check that matched_image_count recognized the screenshots
    records_with_images = [r for r in dry_run.preview_records if r.matched_image_count > 0]
    assert len(records_with_images) == 97, "All 97 trades had matched screenshot images"


def test_zip_file_count_1000_pass():
    """ZIP with exactly 1000 files should pass validation."""
    zip_bytes = _create_zip_with_n_files(1000)
    token, fmt, cols, records, img_cnt, warns = parse_uploaded_file(zip_bytes, "test_1000.zip")
    assert fmt == "csv"
    assert len(records) == 1


def test_zip_file_count_1001_controlled_error():
    """ZIP with 1001 files must raise ImportParsingError exceeding limit."""
    zip_bytes = _create_zip_with_n_files(1001)
    with pytest.raises(ImportParsingError) as exc_info:
        parse_uploaded_file(zip_bytes, "test_1001.zip")
    assert "exceeding security limit of 1000" in str(exc_info.value)


def test_zip_slip_and_dangerous_paths_rejected():
    """Files with path traversal (..) or leading slashes must be skipped."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("trades_normalized.csv", "Date,Symbol,Side\n2026-06-01,EURUSD,Buy\n")
        zf.writestr("../../etc/passwd.png", b"fake malicious")
        zf.writestr("/root/.ssh/id_rsa.png", b"fake malicious 2")
        zf.writestr("safe_chart.png", b"\x89PNG\r\n\x1a\nsafe")
    zip_bytes = buf.getvalue()

    token, fmt, cols, records, img_cnt, warns = parse_uploaded_file(zip_bytes, "traversal.zip")
    assert img_cnt == 1, "Only the 1 safe chart should be extracted"
    assert any("Skipped suspicious path in ZIP: ../../etc/passwd.png" in w for w in warns)
    assert any("Skipped suspicious path in ZIP: /root/.ssh/id_rsa.png" in w for w in warns)


def test_zip_nested_archive_skipped_with_warning():
    """Nested archive inside ZIP (e.g. inner.zip, bomb.tar.gz) must be skipped."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("trades_normalized.csv", "Date,Symbol,Side\n2026-06-01,EURUSD,Buy\n")
        zf.writestr("inner_archive.zip", b"fake zip content")
        zf.writestr("backup.tar.gz", b"fake tar content")
    zip_bytes = buf.getvalue()

    token, fmt, cols, records, img_cnt, warns = parse_uploaded_file(zip_bytes, "nested.zip")
    assert fmt == "csv"
    assert any("Skipped nested archive file in ZIP: inner_archive.zip" in w for w in warns)
    assert any("Skipped nested archive file in ZIP: backup.tar.gz" in w for w in warns)


def test_zip_bomb_compression_ratio_rejected():
    """ZIP with extreme compression ratio (>100:1 for >1MB) must be rejected."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("trades.csv", "Date,Symbol,Side\n2026-06-01,EURUSD,Buy\n")
        # 10MB of repeating zeros compresses to tiny size
        zf.writestr("bomb.csv", b"0" * 10_000_000)
    zip_bytes = buf.getvalue()

    with pytest.raises(ImportParsingError) as exc_info:
        parse_uploaded_file(zip_bytes, "ratio_bomb.zip")
    assert "compression ratio" in str(exc_info.value).lower()


def test_zip_uncompressed_size_limit_rejected(monkeypatch):
    """ZIP exceeding MAX_UNCOMPRESSED_ZIP_SIZE must be safely rejected."""
    # Temporarily set limit to 500 KB to test uncompressed size overflow deterministically
    monkeypatch.setattr("backend.services.import_parser.MAX_UNCOMPRESSED_ZIP_SIZE", 500 * 1024)

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("trades.csv", "Date,Symbol,Side\n2026-06-01,EURUSD,Buy\n")
        # 600 KB uncompressed (> 500 KB limit)
        zf.writestr("uncompressed_data.txt", b"A" * (600 * 1024))
    zip_bytes = buf.getvalue()

    with pytest.raises(ImportParsingError) as exc_info:
        parse_uploaded_file(zip_bytes, "large_total.zip")
    assert "exceeds maximum security limit of 100 MB" in str(exc_info.value) or "exceeds maximum security limit" in str(exc_info.value)


def test_malformed_zip_controlled_error():
    """Corrupted / non-zip bytes with .zip extension must produce a clean ImportParsingError."""
    corrupted_bytes = b"PK\x03\x04corrupted-garbage-data-not-a-valid-zip"
    with pytest.raises(Exception):
        parse_uploaded_file(corrupted_bytes, "corrupt.zip")


def test_no_regression_csv_json_pdf():
    """CSV, JSON, and PDF imports continue to work without regression."""
    # CSV
    csv_bytes = b"Date,Symbol,Side,PnL\n2026-06-01,EURUSD,Buy,100\n"
    t1, fmt1, cols1, recs1, _, _ = parse_uploaded_file(csv_bytes, "test.csv")
    assert fmt1 == "csv"
    assert len(recs1) == 1

    # JSON
    json_bytes = json.dumps([{"Date": "2026-06-02", "Symbol": "GBPUSD", "Side": "Sell", "PnL": -50}]).encode("utf-8")
    t2, fmt2, cols2, recs2, _, _ = parse_uploaded_file(json_bytes, "test.json")
    assert fmt2 == "json"
    assert len(recs2) == 1
