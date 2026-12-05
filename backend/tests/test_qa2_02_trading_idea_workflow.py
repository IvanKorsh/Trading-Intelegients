import io
from datetime import date
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.database import Base
from backend.models.trade import TradingIdea, Execution, DescriptionBlock, Attachment
from backend.models.account import Account

def test_qa2_02_backend_workflow_lifecycle(client, isolated_env):
    """
    Backend integration test for QA2-02:
    - Additive timeframe in DescriptionBlock
    - Automatic idea status lifecycle (Planned -> In Progress -> Closed -> Missed -> Re-entry)
    - Filtering of empty template blocks
    - Historical trade compatibility (NULL timeframe)
    - Multiple timeframes and multi-account executions
    """
    # 1. Create 2 accounts
    acc1_res = client.post("/api/v1/accounts", json={
        "name": "FTMO Challenge 100k", "provider": "FTMO", "account_type": "Prop Challenge",
        "currency": "USD", "default_risk_pct": 0.5
    })
    assert acc1_res.status_code == 201
    acc1_id = acc1_res.json()["id"]

    acc2_res = client.post("/api/v1/accounts", json={
        "name": "FundedNext 50k", "provider": "FundedNext", "account_type": "Prop Funded",
        "currency": "USD", "default_risk_pct": 1.0
    })
    assert acc2_res.status_code == 201
    acc2_id = acc2_res.json()["id"]

    # 2. Upload test screenshot
    fake_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRchart4h".ljust(50, b"\x00")
    upload_res = client.post(
        "/api/v1/attachments/upload",
        files={"file": ("chart_4h.png", io.BytesIO(fake_png), "image/png")},
        data={"draft_id": "draft-qa2-02"}
    )
    assert upload_res.status_code == 201
    att1_id = upload_res.json()["id"]

    fake_png_15m = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRchart15m".ljust(50, b"\x00")
    upload_res_2 = client.post(
        "/api/v1/attachments/upload",
        files={"file": ("chart_15m.png", io.BytesIO(fake_png_15m), "image/png")},
        data={"draft_id": "draft-qa2-02"}
    )
    assert upload_res_2.status_code == 201
    att2_id = upload_res_2.json()["id"]

    # SCENARIO A: Planned Trading Idea (0 executions) with 1 Shared Analysis block
    planned_payload = {
        "client_id": "idea-planned-001",
        "instrument": "EURUSD",
        "title": "Planned EURUSD Sweep",
        "status": "closed",  # Ignored by backend - auto-determines "open" for planned
        "executions": [],     # 0 executions
        "blocks": [
            {
                "section": "analysis",
                "timeframe": "4H",
                "content": "Anticipating 4H liquidity sweep before London open",
                "attachment_ids": [att1_id]
            },
            # Empty template block that should NOT be saved in DB
            {
                "section": "analysis",
                "timeframe": None,
                "content": "",
                "attachment_ids": []
            }
        ]
    }
    create_planned_res = client.post("/api/v1/journal/ideas", json=planned_payload)
    assert create_planned_res.status_code == 201, create_planned_res.text
    planned_idea = create_planned_res.json()
    assert planned_idea["status"] == "open"
    assert len(planned_idea["executions"]) == 0
    # Exactly 1 block saved; the empty block was filtered out
    assert len(planned_idea["blocks"]) == 1
    assert planned_idea["blocks"][0]["timeframe"] == "4H"
    assert planned_idea["blocks"][0]["content"] == "Anticipating 4H liquidity sweep before London open"
    assert len(planned_idea["blocks"][0]["attachments"]) == 1

    # SCENARIO B: Execute Idea (Re-entry / Adding open execution on Account 1) -> In Progress
    update_exec_payload = {
        "executions": [
            {
                "account_id": acc1_id,
                "direction": "Long",
                "entry_date": "2026-10-14",
                "entry_time": "09:30:00",
                "timezone": "Europe/Kyiv",
                "entry_time_source": "confirmed",
                "actual_risk_pct": 0.5,
                "planned_rr": 3.0,
                "result": "Open"
            }
        ],
        "blocks": [
            {
                "section": "analysis",
                "timeframe": "4H",
                "content": "Anticipating 4H liquidity sweep before London open",
                "attachment_ids": [att1_id]
            },
            {
                "section": "analysis",
                "timeframe": "15M",
                "content": "15M MSS confirmed with displacement",
                "attachment_ids": [att2_id]
            }
        ]
    }
    update_res = client.put(f"/api/v1/journal/ideas/{planned_idea['id']}", json=update_exec_payload)
    assert update_res.status_code == 200, update_res.text
    in_progress_idea = update_res.json()
    assert in_progress_idea["status"] == "open"  # In Progress
    assert len(in_progress_idea["executions"]) == 1
    assert in_progress_idea["executions"][0]["result"] == "Open"
    assert len(in_progress_idea["blocks"]) == 2
    assert in_progress_idea["blocks"][1]["timeframe"] == "15M"

    # SCENARIO C: Multi-account execution & Closing all executions -> Closed
    close_all_payload = {
        "executions": [
            {
                "account_id": acc1_id,
                "direction": "Long",
                "entry_date": "2026-10-14",
                "entry_time": "09:30:00",
                "exit_date": "2026-10-14",
                "exit_time": "11:00:00",
                "timezone": "Europe/Kyiv",
                "entry_time_source": "confirmed",
                "actual_risk_pct": 0.5,
                "realized_r": 2.5,
                "result": "Win"
            },
            {
                "account_id": acc2_id,
                "direction": "Long",
                "entry_date": "2026-10-14",
                "entry_time": "09:31:00",
                "exit_date": "2026-10-14",
                "exit_time": "11:00:00",
                "timezone": "Europe/Kyiv",
                "entry_time_source": "confirmed",
                "actual_risk_pct": 1.0,
                "realized_r": 2.5,
                "result": "Win"
            }
        ]
    }
    close_res = client.put(f"/api/v1/journal/ideas/{planned_idea['id']}", json=close_all_payload)
    assert close_res.status_code == 200
    closed_idea = close_res.json()
    assert closed_idea["status"] == "closed"
    assert len(closed_idea["executions"]) == 2

    # SCENARIO D: Re-entry on existing closed idea (add 3rd execution with Open) -> In Progress
    reentry_payload = {
        "executions": [
            {
                "account_id": acc1_id,
                "direction": "Long",
                "entry_date": "2026-10-14",
                "entry_time": "09:30:00",
                "exit_date": "2026-10-14",
                "exit_time": "11:00:00",
                "timezone": "Europe/Kyiv",
                "entry_time_source": "confirmed",
                "actual_risk_pct": 0.5,
                "realized_r": 2.5,
                "result": "Win"
            },
            {
                "account_id": acc2_id,
                "direction": "Long",
                "entry_date": "2026-10-14",
                "entry_time": "09:31:00",
                "exit_date": "2026-10-14",
                "exit_time": "11:00:00",
                "timezone": "Europe/Kyiv",
                "entry_time_source": "confirmed",
                "actual_risk_pct": 1.0,
                "realized_r": 2.5,
                "result": "Win"
            },
            {
                "account_id": acc1_id,
                "direction": "Long",
                "entry_date": "2026-10-14",
                "entry_time": "14:15:00",
                "timezone": "Europe/Kyiv",
                "entry_time_source": "confirmed",
                "actual_risk_pct": 0.5,
                "result": "Open"  # Re-entry!
            }
        ]
    }
    reentry_res = client.put(f"/api/v1/journal/ideas/{planned_idea['id']}", json=reentry_payload)
    assert reentry_res.status_code == 200
    reentry_idea = reentry_res.json()
    assert reentry_idea["status"] == "open"  # Automatically back In Progress!
    assert len(reentry_idea["executions"]) == 3

    # SCENARIO E: User explicitly marks an idea as Missed
    missed_payload = {
        "client_id": "idea-missed-001",
        "instrument": "XAUUSD",
        "title": "Gold Missed Entry",
        "status": "missed",
        "executions": [],
        "blocks": [
            {
                "section": "analysis",
                "timeframe": "1H",
                "content": "Price ran without giving limit fill"
            }
        ]
    }
    missed_res = client.post("/api/v1/journal/ideas", json=missed_payload)
    assert missed_res.status_code == 201
    missed_idea = missed_res.json()
    assert missed_idea["status"] == "missed"

    # SCENARIO F: Backward compatibility with historical ideas having NULL timeframe
    historical_payload = {
        "client_id": "idea-historical-001",
        "instrument": "BTCUSDT",
        "title": "Legacy Idea without Timeframe",
        "status": "closed",
        "executions": [
            {
                "account_id": acc1_id,
                "direction": "Short",
                "entry_date": "2026-10-01",
                "actual_risk_pct": 0.5,
                "realized_r": -1.0,
                "result": "Lose"
            }
        ],
        "blocks": [
            {
                "section": "analysis",
                "timeframe": None,  # Legacy NULL
                "content": "Legacy description block with no timeframe"
            }
        ]
    }
    hist_res = client.post("/api/v1/journal/ideas", json=historical_payload)
    assert hist_res.status_code == 201
    hist_idea = hist_res.json()
    assert hist_idea["blocks"][0]["timeframe"] is None
    assert hist_idea["blocks"][0]["content"] == "Legacy description block with no timeframe"
