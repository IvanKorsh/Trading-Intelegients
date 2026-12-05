import io
import json
import zipfile
from datetime import datetime, date, timedelta
from pathlib import Path
import openpyxl
import pymupdf
import pytest
from starlette.testclient import TestClient

from backend.models.account import Account
from backend.models.catalogs import Instrument, Strategy
from backend.models.trade import TradingIdea, Execution, DelayedReview
from backend.models.import_batch import ImportBatch, ImportRecord
from backend.services.import_parser import (
    parse_csv_bytes,
    parse_xlsx_bytes,
    parse_json_bytes,
    parse_pdf_bytes,
    parse_zip_bytes,
    parse_uploaded_file,
    ImportParsingError,
)
from backend.services.import_service import (
    suggest_schema_mapping,
    run_dry_run_validation,
    commit_import_batch,
    rollback_import_batch,
)


def test_csv_parser_delimiters_and_encodings():
    # 1. Comma separated UTF-8
    csv_comma = "Date,Symbol,Side,Price,P&L\n2026-03-01,EURUSD,Buy,1.0850,150.00\n2026-03-02,GBPUSD,Sell,1.2650,-75.00"
    cols, records, warns = parse_csv_bytes(csv_comma.encode("utf-8"), "test.csv")
    assert cols == ["Date", "Symbol", "Side", "Price", "P&L"]
    assert len(records) == 2
    assert records[0]["Symbol"] == "EURUSD"
    assert records[1]["Price"] == "1.2650"

    # 2. Semicolon separated CP1251
    csv_semi = "Дата;Інструмент;Тип;Прибуток\n2026-03-01;BTCUSDT;Long;350\n"
    cols2, records2, warns2 = parse_csv_bytes(csv_semi.encode("cp1251"), "test_cp1251.csv")
    assert "Інструмент" in cols2 or "Column_2" in cols2
    assert len(records2) == 1
    assert any("fallback encoding" in w for w in warns2)

    # 3. Tab separated
    csv_tab = "Open_Time\tTicker\tVolume\n2026-03-05 10:00:00\tNAS100\t1.5\n"
    cols3, records3, _ = parse_csv_bytes(csv_tab.encode("utf-8"), "test.tsv")
    assert cols3 == ["Open_Time", "Ticker", "Volume"]
    assert len(records3) == 1
    assert records3[0]["Ticker"] == "NAS100"


def test_xlsx_parser():
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Trades"
    ws.append(["Entry Date", "Pair", "Direction", "Realized R", "PnL"])
    ws.append(["2026-04-10", "USDCAD", "Short", 2.5, 500.0])
    ws.append(["2026-04-11", "AUDUSD", "Long", -1.0, -200.0])

    buf = io.BytesIO()
    wb.save(buf)
    file_bytes = buf.getvalue()

    cols, records, warns = parse_xlsx_bytes(file_bytes, "trades.xlsx")
    assert cols == ["Entry Date", "Pair", "Direction", "Realized R", "PnL"]
    assert len(records) == 2
    assert records[0]["Pair"] == "USDCAD"
    assert float(records[0]["Realized R"]) == 2.5
    assert float(records[1]["Realized R"]) == -1.0


def test_json_parser():
    # Array of dicts
    json_data = [
        {"timestamp": "2026-05-01", "symbol": "ETHUSDT", "side": "Buy", "profit": 120.5},
        {"timestamp": "2026-05-02", "symbol": "SOLUSDT", "side": "Sell", "profit": -40.0},
    ]
    cols, records, _ = parse_json_bytes(json.dumps(json_data).encode("utf-8"), "trades.json")
    assert "symbol" in cols and "profit" in cols
    assert len(records) == 2
    assert records[0]["symbol"] == "ETHUSDT"

    # Nested object {"trades": [...]}
    nested = {"trades": [{"date": "2026-05-03", "asset": "XAUUSD"}]}
    cols2, records2, _ = parse_json_bytes(json.dumps(nested).encode("utf-8"), "trades.json")
    assert len(records2) == 1
    assert records2[0]["asset"] == "XAUUSD"


def test_zip_security_guards_and_extraction():
    # 1. Safe ZIP with CSV and an image
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("trades.csv", "Date,Symbol,Side,Screenshot\n2026-06-01,EURUSD,Buy,chart1.png\n")
        zf.writestr("chart1.png", b"\x89PNG\r\n\x1a\nfakeimagebytes")
    safe_zip_bytes = buf.getvalue()

    token, fmt, cols, records, img_cnt, warns = parse_uploaded_file(safe_zip_bytes, "archive.zip")
    assert fmt == "csv"
    assert cols == ["Date", "Symbol", "Side", "Screenshot"]
    assert len(records) == 1
    assert img_cnt == 1

    # 2. Path Traversal Guard
    buf_trav = io.BytesIO()
    with zipfile.ZipFile(buf_trav, "w") as zf:
        zf.writestr("trades.csv", "Date,Symbol\n2026-06-01,EURUSD\n")
        zf.writestr("../../../etc/passwd.png", b"fake")
    trav_zip_bytes = buf_trav.getvalue()
    token_t, fmt_t, cols_t, recs_t, img_cnt_t, warns_t = parse_uploaded_file(trav_zip_bytes, "trav.zip")
    assert any("Skipped suspicious path" in w for w in warns_t)

    # 3. Zip Bomb Ratio Guard
    buf_bomb = io.BytesIO()
    with zipfile.ZipFile(buf_bomb, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        # 10MB of zeroes compresses to very few bytes (>1000:1 ratio)
        zf.writestr("huge.csv", b"0" * 5_000_000)
    bomb_bytes = buf_bomb.getvalue()
    with pytest.raises(ImportParsingError) as exc_info:
        parse_uploaded_file(bomb_bytes, "bomb.zip")
    assert "compression ratio" in str(exc_info.value).lower()


def test_pdf_parser_fallback_and_warning():
    # Create simple PDF using pymupdf
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((50, 50), "Historical Trading Statement\nDate: 2026-07-01 EURUSD Buy 1.0900")
    pdf_bytes = doc.tobytes()

    cols, records, warns = parse_pdf_bytes(pdf_bytes, "statement.pdf")
    assert any("limitation" in w.lower() for w in warns)
    assert len(records) > 0


def test_heuristic_schema_mapping():
    columns = [
        "Trade Date",
        "Asset Pair",
        "Order Direction",
        "Entry Px",
        "Exit Px",
        "Position Size",
        "Net Profit",
        "R-Multiple",
        "Trade Outcome",
        "Trading System",
        "Tags",
        "Broker",
        "Comments",
        "Chart File",
    ]
    res = suggest_schema_mapping(columns, sample_rows=[], use_ai=False)
    assert res.mapping["symbol"] == "Asset Pair"
    assert res.mapping["direction"] == "Order Direction"
    assert res.mapping["entry_date"] == "Trade Date"
    assert res.mapping["entry_price"] == "Entry Px"
    assert res.mapping["exit_price"] == "Exit Px"
    assert res.mapping["quantity"] == "Position Size"
    assert res.mapping["pnl"] == "Net Profit"
    assert res.mapping["realized_r"] == "R-Multiple"
    assert res.mapping["result"] == "Trade Outcome"
    assert res.mapping["strategy_name"] == "Trading System"
    assert res.mapping["setup_factors"] == "Tags"
    assert res.mapping["account_name"] == "Broker"
    assert res.mapping["notes"] == "Comments"
    assert res.mapping["screenshot"] == "Chart File"
    assert res.confidence["symbol"] >= 0.75


def test_dry_run_validation_and_anomaly_preservation(client: TestClient, isolated_env):
    db = isolated_env["SessionLocal"]()

    # 1. Setup staging file with Zero R anomaly and clean trade
    csv_content = (
        "Date,Symbol,Side,Price,R,Result,Profit\n"
        "2026-08-01,EURUSD,Buy,1.0800,2.0,Win,200\n"
        "2026-08-02,GBPUSD,Sell,1.2500,0.0,Lose,-50\n"  # ANOMALY: R=0 with Lose!
        ",UNKNOWN_MISSING_DATE,,1.1000,1.0,Win,100\n"  # ERROR: Missing date
    )
    token, _, _, _, _, _ = parse_uploaded_file(csv_content.encode("utf-8"), "anomalies.csv")

    mapping = {
        "entry_date": "Date",
        "symbol": "Symbol",
        "direction": "Side",
        "entry_price": "Price",
        "realized_r": "R",
        "result": "Result",
        "pnl": "Profit",
    }

    dry_run_res = run_dry_run_validation(db, token, mapping)
    summary = dry_run_res.summary
    assert summary.total_rows == 3
    assert summary.zero_r_anomalies == 1
    assert summary.valid_rows == 1  # 1 valid, 1 warning (anomaly), 1 error
    assert summary.warning_rows == 1
    assert summary.error_rows == 1

    # Check that Row 2 preserved R=0.0 and Result=Lose
    r2 = dry_run_res.preview_records[1]
    assert r2.realized_r == 0.0
    assert r2.result == "Lose"
    assert any("Anomaly preserved" in m for m in r2.messages)


def test_commit_import_with_pre_backup_and_db_persistence(client: TestClient, isolated_env):
    db = isolated_env["SessionLocal"]()

    # Seed an account and strategy
    acc = Account(
        name="FTMO Master",
        provider="FTMO",
        account_type="Prop Funded",
        initial_balance=50000.0,
        currency="USD",
        default_risk_pct=1.0,
        is_active=True,
    )
    strat = Strategy(name="FVG Reversal", is_active=True)
    db.add_all([acc, strat])
    db.commit()

    csv_data = (
        "Open_Time,Ticker,Side,Entry,Exit,R,Result,PnL,System,Tags,Notes,Extra_Source_Col\n"
        "2026-08-10 09:30:00,EURUSD,Buy,1.0850,1.0900,2.5,Win,500,FVG Reversal,Liquidity Sweep,Clean reaction,KeepMe\n"
        "2026-08-11 14:00:00,NAS100,Sell,18500,18600,-1.0,Lose,-200,FVG Reversal,Order Block,Early exit,KeepMe2\n"
    )
    token, _, _, _, _, _ = parse_uploaded_file(csv_data.encode("utf-8"), "trades_to_commit.csv")

    mapping = {
        "entry_date": "Open_Time",
        "symbol": "Ticker",
        "direction": "Side",
        "entry_price": "Entry",
        "exit_price": "Exit",
        "realized_r": "R",
        "result": "Result",
        "pnl": "PnL",
        "strategy_name": "System",
        "setup_factors": "Tags",
        "notes": "Notes",
    }

    commit_res = commit_import_batch(
        db=db,
        file_token=token,
        mapping=mapping,
        batch_name="Test Batch 001",
        default_account_id=acc.id,
    )

    assert commit_res.imported_executions == 2
    assert commit_res.imported_ideas == 2
    assert commit_res.status == "completed"
    assert Path(commit_res.backup_file).exists()

    # Verify database records
    ideas = db.query(TradingIdea).all()
    assert len(ideas) == 2
    assert ideas[0].instrument == "EURUSD"
    assert ideas[0].strategy_name_snapshot == "FVG Reversal"

    execs = db.query(Execution).all()
    assert len(execs) == 2
    assert execs[0].realized_r == 2.5
    assert execs[0].pnl_amount == 500.0

    # Verify raw unmapped column preserved in ImportRecord
    records = db.query(ImportRecord).filter(ImportRecord.batch_id == commit_res.batch_id).all()
    assert len(records) == 2
    assert json.loads(records[0].raw_data)["Extra_Source_Col"] == "KeepMe"
    assert json.loads(records[1].raw_data)["Extra_Source_Col"] == "KeepMe2"


def test_safe_rollback_preserves_modified_trades(client: TestClient, isolated_env):
    db = isolated_env["SessionLocal"]()

    acc = Account(name="Personal Live", provider="Personal", account_type="Personal Live", initial_balance=10000.0, currency="USD", default_risk_pct=1.0, is_active=True)
    db.add(acc)
    db.commit()

    csv_data = (
        "Date,Symbol,Side,Price,R,Result\n"
        "2026-09-01,EURUSD,Buy,1.0800,1.5,Win\n"
        "2026-09-02,GBPUSD,Sell,1.2600,-1.0,Lose\n"
    )
    token, _, _, _, _, _ = parse_uploaded_file(csv_data.encode("utf-8"), "rollback_test.csv")
    mapping = {
        "entry_date": "Date",
        "symbol": "Symbol",
        "direction": "Side",
        "entry_price": "Price",
        "realized_r": "R",
        "result": "Result",
    }

    commit_res = commit_import_batch(
        db=db,
        file_token=token,
        mapping=mapping,
        batch_name="Rollback Test Batch",
        default_account_id=acc.id,
    )

    records = db.query(ImportRecord).filter(ImportRecord.batch_id == commit_res.batch_id).all()
    exec1_id = records[0].created_execution_id
    exec2_id = records[1].created_execution_id

    # User reviews or modifies exec1
    review = DelayedReview(
        execution_id=exec1_id,
        status="completed",
        blind_mode_used=True,
        entry_rating=5,
        discipline_rating=5,
        key_takeaway="User carefully reviewed this trade in W5",
    )
    db.add(review)
    db.commit()

    # Execute Rollback
    rollback_res = rollback_import_batch(db, commit_res.batch_id)
    assert rollback_res.rolled_back_executions == 1  # only unedited exec2 deleted
    assert rollback_res.skipped_modified_executions == 1  # exec1 preserved!
    assert rollback_res.status == "rolled_back"

    # Verify in DB: exec1 still exists, exec2 deleted
    assert db.query(Execution).filter(Execution.id == exec1_id).first() is not None
    assert db.query(Execution).filter(Execution.id == exec2_id).first() is None
