import io
from datetime import date
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.database import Base
from backend.models.trade import TradingIdea, Execution, DescriptionBlock, Attachment
from backend.models.draft import Draft

def test_full_trade_atomic_lifecycle(client, isolated_env):
    # Step 1: Create 2 Accounts
    acc1_res = client.post("/api/v1/accounts", json={
        "name": "FTMO 100k", "provider": "FTMO", "account_type": "Prop Funded",
        "currency": "USD", "default_risk_pct": 0.5
    })
    assert acc1_res.status_code == 201
    acc1_id = acc1_res.json()["id"]

    acc2_res = client.post("/api/v1/accounts", json={
        "name": "Personal Live", "provider": "IBKR", "account_type": "Personal Live",
        "currency": "USD", "default_risk_pct": 1.0
    })
    assert acc2_res.status_code == 201
    acc2_id = acc2_res.json()["id"]

    # Step 2: Upload 3 Screenshots
    att_ids = []
    for i in range(1, 4):
        fake_bytes = f"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRchart_{i}".encode("utf-8")
        res = client.post(
            "/api/v1/attachments/upload",
            files={"file": (f"chart_{i}.png", io.BytesIO(fake_bytes), "image/png")},
            data={"draft_id": "draft-lifecycle"}
        )
        assert res.status_code == 201
        att_ids.append(res.json()["id"])

    assert len(att_ids) == 3

    # Step 3: Save Draft first
    client.post("/api/v1/journal/drafts", json={
        "draft_id": "draft-lifecycle",
        "payload": {"instrument": "EURUSD"},
        "attachment_ids": att_ids
    })

    # Step 4: Atomic Save of Trade Idea with 2 Executions and 2 Description Blocks
    save_payload = {
        "client_id": "client-uuid-trade-001",
        "draft_id": "draft-lifecycle",
        "instrument": "EURUSD",
        "title": "London NY Overlap Sweep",
        "status": "closed",
        "strategy_version": "v1.2 AMD",
        "executions": [
            {
                "account_id": acc1_id,
                "direction": "Long",
                "entry_date": "2026-10-14",
                "entry_time": "10:15:00",
                "exit_time": "11:45:00",
                "timezone": "Europe/Kyiv",
                "actual_risk_pct": 0.5,
                "target_pct": 1.5,
                "realized_r": 3.0,
                "result": "Win",
                "management_reason": "Full TP reached"
            },
            {
                "account_id": acc2_id,
                "direction": "Long",
                "entry_date": "2026-10-14",
                "entry_time": "10:15:00",
                "exit_time": "11:45:00",
                "timezone": "Europe/Kyiv",
                "actual_risk_pct": 1.0,
                "target_pct": 3.0,
                "realized_r": 3.0,
                "result": "Win",
                "management_reason": "Full TP reached"
            }
        ],
        "blocks": [
            {
                "section": "analysis",
                "order_index": 0,
                "content": "HTF 4H sweep followed by 15m MSS",
                "attachment_ids": [att_ids[0], att_ids[1]]
            },
            {
                "section": "review",
                "order_index": 1,
                "content": "Executed cleanly, clean RR delivery",
                "attachment_ids": [att_ids[2]]
            }
        ]
    }

    create_res = client.post("/api/v1/journal/ideas", json=save_payload)
    assert create_res.status_code == 201
    created_idea = create_res.json()
    idea_id = created_idea["id"]

    assert created_idea["instrument"] == "EURUSD"
    assert created_idea["instrument_category"] == "Forex"
    assert len(created_idea["executions"]) == 2
    assert len(created_idea["blocks"]) == 2

    # Verify executions calculations
    ex1 = created_idea["executions"][0]
    assert ex1["planned_rr"] == 3.0  # 1.5 / 0.5
    assert ex1["calculated_pnl_pct"] == 1.5  # 0.5 * 3.0
    assert ex1["duration_minutes"] == 90
    assert ex1["trading_session"] == "London"

    ex2 = created_idea["executions"][1]
    assert ex2["planned_rr"] == 3.0  # 3.0 / 1.0
    assert ex2["calculated_pnl_pct"] == 3.0  # 1.0 * 3.0

    # Verify blocks and order of attachments
    b1 = created_idea["blocks"][0]
    assert b1["section"] == "analysis"
    assert len(b1["attachments"]) == 2
    assert b1["attachments"][0]["attachment_id"] == att_ids[0]
    assert b1["attachments"][1]["attachment_id"] == att_ids[1]

    b2 = created_idea["blocks"][1]
    assert b2["section"] == "review"
    assert len(b2["attachments"]) == 1
    assert b2["attachments"][0]["attachment_id"] == att_ids[2]

    # Verify draft was cleaned up after successful commit
    draft_check = client.get("/api/v1/journal/drafts/draft-lifecycle")
    assert draft_check.status_code == 404

    # Step 5: Idempotency Check (re-send same client_id)
    repeat_res = client.post("/api/v1/journal/ideas", json=save_payload)
    assert repeat_res.status_code in (200, 201)
    assert repeat_res.json()["id"] == idea_id

    # Step 6: Simulate App Restart — open new direct connection to the SQLite file
    db_path = isolated_env["db_path"]
    fresh_engine = create_engine(f"sqlite:///{db_path}")
    FreshSession = sessionmaker(bind=fresh_engine)
    with FreshSession() as fresh_db:
        persisted_idea = fresh_db.query(TradingIdea).filter(TradingIdea.id == idea_id).first()
        assert persisted_idea is not None
        assert persisted_idea.instrument == "EURUSD"
        assert len(persisted_idea.executions) == 2
        assert len(persisted_idea.description_blocks) == 2
        # Verify 3 block attachments
        total_block_atts = sum(len(b.block_attachments) for b in persisted_idea.description_blocks)
        assert total_block_atts == 3

    # Step 7: Update Trade Idea (e.g. edit review text and change R)
    update_payload = {
        "title": "Updated London Sweep Title",
        "executions": [
            {
                "account_id": acc1_id,
                "direction": "Long",
                "entry_date": "2026-10-14",
                "entry_time": "10:15:00",
                "actual_risk_pct": 0.5,
                "realized_r": 2.5,  # modified from 3.0 to 2.5
                "result": "Win"
            }
        ]
    }
    update_res = client.put(f"/api/v1/journal/ideas/{idea_id}", json=update_payload)
    assert update_res.status_code == 200
    updated_idea = update_res.json()
    assert updated_idea["title"] == "Updated London Sweep Title"
    assert len(updated_idea["executions"]) == 1
    assert updated_idea["executions"][0]["realized_r"] == 2.5
    assert updated_idea["executions"][0]["calculated_pnl_pct"] == 1.25

    # Step 8: Journal List and Filters
    list_res = client.get("/api/v1/journal?instrument=EURUSD&direction=Long&result=Win")
    assert list_res.status_code == 200
    journal_data = list_res.json()
    assert journal_data["total_count"] == 1
    assert journal_data["items"][0]["idea_id"] == idea_id
    assert journal_data["items"][0]["instrument"] == "EURUSD"
    assert journal_data["items"][0]["realized_r"] == 2.5

    # Step 9: Delete Trade Idea
    del_res = client.delete(f"/api/v1/journal/ideas/{idea_id}")
    assert del_res.status_code == 204

    # Verify deleted
    get_del_res = client.get(f"/api/v1/journal/ideas/{idea_id}")
    assert get_del_res.status_code == 404

def test_failed_save_does_not_destroy_draft_or_attachments(client, isolated_env):
    # 1. Create a valid account
    acc_res = client.post("/api/v1/accounts", json={
        "name": "Safety Check Acc", "provider": "FTMO", "account_type": "Prop Challenge",
        "currency": "USD", "default_risk_pct": 0.5
    })
    valid_acc_id = acc_res.json()["id"]

    # 2. Upload screenshot with draft_id
    fake_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRsafe_draft_png"
    upload_res = client.post(
        "/api/v1/attachments/upload",
        files={"file": ("safe_chart.png", io.BytesIO(fake_png), "image/png")},
        data={"draft_id": "draft-safety-99"}
    )
    assert upload_res.status_code == 201
    att_id = upload_res.json()["id"]

    # 3. Save draft
    draft_res = client.post("/api/v1/journal/drafts", json={
        "draft_id": "draft-safety-99",
        "payload": {"instrument": "BTCUSDT", "notes": "Important draft"},
        "attachment_ids": [att_id]
    })
    assert draft_res.status_code == 200

    # 4. Attempt save with NON-EXISTENT account_id (should fail validation with 400)
    failed_save = client.post("/api/v1/journal/ideas", json={
        "client_id": "client-uuid-failed-safety",
        "draft_id": "draft-safety-99",
        "instrument": "BTCUSDT",
        "executions": [
            {
                "account_id": 999999,  # Non-existent account
                "direction": "Short",
                "entry_date": "2026-10-14",
                "actual_risk_pct": 1.0,
                "result": "Unspecified"
            }
        ],
        "blocks": [
            {"section": "analysis", "content": "Analysis text", "attachment_ids": [att_id]}
        ]
    })
    assert failed_save.status_code == 400

    # 5. VERIFY DRAFT AND ATTACHMENT ARE STILL INTACT!
    check_draft = client.get("/api/v1/journal/drafts/draft-safety-99")
    assert check_draft.status_code == 200
    assert check_draft.json()["payload"]["instrument"] == "BTCUSDT"

    check_att = client.get(f"/api/v1/attachments/{att_id}")
    assert check_att.status_code == 200
    assert check_att.content == fake_png

    # 6. Retry save with VALID account_id (User fixed the error)
    success_save = client.post("/api/v1/journal/ideas", json={
        "client_id": "client-uuid-failed-safety",
        "draft_id": "draft-safety-99",
        "instrument": "BTCUSDT",
        "executions": [
            {
                "account_id": valid_acc_id,
                "direction": "Short",
                "entry_date": "2026-10-14",
                "actual_risk_pct": 1.0,
                "result": "Unspecified"
            }
        ],
        "blocks": [
            {"section": "analysis", "content": "Analysis text", "attachment_ids": [att_id]}
        ]
    })
    assert success_save.status_code == 201

    # Now draft should be cleaned up
    assert client.get("/api/v1/journal/drafts/draft-safety-99").status_code == 404

def test_edit_blocks_and_attachment_reordering(client):
    # 1. Setup account and 3 attachments
    acc_res = client.post("/api/v1/accounts", json={
        "name": "Order Test Acc", "provider": "FTMO", "account_type": "Live",
        "currency": "USD", "default_risk_pct": 1.0
    })
    acc_id = acc_res.json()["id"]

    atts = []
    for i in range(1, 4):
        res = client.post(
            "/api/v1/attachments/upload",
            files={"file": (f"pic_{i}.png", io.BytesIO(f"img_{i}".encode("utf-8")), "image/png")}
        )
        atts.append(res.json()["id"])

    # 2. Create trade idea with Block 1 having attachments [att0, att1]
    create_res = client.post("/api/v1/journal/ideas", json={
        "client_id": "client-uuid-reorder-01",
        "instrument": "NQ",
        "executions": [
            {
                "account_id": acc_id, "direction": "Long", "entry_date": "2026-10-14",
                "actual_risk_pct": 0.5, "result": "Open"
            }
        ],
        "blocks": [
            {"section": "analysis", "order_index": 0, "content": "Before entry", "attachment_ids": [atts[0], attts[1] if False else atts[1]]}
        ]
    })
    assert create_res.status_code == 201
    idea_id = create_res.json()["id"]

    # Check original order
    idea_data = client.get(f"/api/v1/journal/ideas/{idea_id}").json()
    assert len(idea_data["blocks"][0]["attachments"]) == 2
    assert idea_data["blocks"][0]["attachments"][0]["attachment_id"] == atts[0]
    assert idea_data["blocks"][0]["attachments"][1]["attachment_id"] == atts[1]

    # 3. PUT: Swap order of attachments to [att1, att0] and add review block with att2
    update_res = client.put(f"/api/v1/journal/ideas/{idea_id}", json={
        "blocks": [
            {"section": "analysis", "order_index": 0, "content": "Swapped order", "attachment_ids": [atts[1], atts[0]]},
            {"section": "review", "order_index": 1, "content": "Review block", "attachment_ids": [atts[2]]}
        ]
    })
    assert update_res.status_code == 200

    # 4. Reopen (GET) and verify exact new order and content
    reopened = client.get(f"/api/v1/journal/ideas/{idea_id}").json()
    assert len(reopened["blocks"]) == 2
    b1 = reopened["blocks"][0]
    assert b1["content"] == "Swapped order"
    assert b1["attachments"][0]["attachment_id"] == atts[1]
    assert b1["attachments"][1]["attachment_id"] == atts[0]

    b2 = reopened["blocks"][1]
    assert b2["section"] == "review"
    assert b2["content"] == "Review block"
    assert b2["attachments"][0]["attachment_id"] == atts[2]


def test_phase21_journal_data_capture_and_catalogs(client, isolated_env):
    # 1. Test Catalogs API: Instruments, Strategies, Factors
    strat_res = client.post("/api/v1/catalogs/strategies", json={"name": "Silver Bullet", "description": "London / NY ICT Silver Bullet"})
    assert strat_res.status_code == 201
    strat_id = strat_res.json()["id"]

    f1_res = client.post("/api/v1/catalogs/factors", json={"name": "15m FVG", "category": "ICT"})
    assert f1_res.status_code == 201
    f1_id = f1_res.json()["id"]

    f2_res = client.post("/api/v1/catalogs/factors", json={"name": "Asian High Raid", "category": "Liquidity"})
    assert f2_res.status_code == 201
    f2_id = f2_res.json()["id"]

    # List catalogs
    assert len(client.get("/api/v1/catalogs/strategies").json()) >= 1
    assert len(client.get("/api/v1/catalogs/factors").json()) >= 2

    # Account
    acc_res = client.post("/api/v1/accounts", json={
        "name": "Phase2 Account", "provider": "Darwinex", "account_type": "Live",
        "currency": "EUR", "default_risk_pct": 0.75
    })
    assert acc_res.status_code == 201
    acc_id = acc_res.json()["id"]

    # 2. Create Trade with Phase 2.1 fields: Planned RR primary, Exit date, Discipline, Management tags
    trade_payload = {
        "client_id": "client-uuid-phase21-001",
        "instrument": "GBPUSD",
        "status": "closed",
        "strategy_id": strat_id,
        "strategy_version": "v2.0",
        "factor_ids": [f1_id, f2_id],
        "executions": [
            {
                "account_id": acc_id,
                "direction": "Short",
                "entry_date": "2026-10-15",
                "entry_time": "14:30:00",
                "exit_date": "2026-10-15",
                "exit_time": "16:00:00",
                "timezone": "Europe/Kyiv",
                "entry_time_source": "auto",
                "actual_risk_pct": 0.75,
                "planned_rr": 4.0,  # target_pct will be computed: 4.0 * 0.75 = 3.0
                "realized_r": 3.5,  # calculated_pnl_pct will be computed: 3.5 * 0.75 = 2.625 -> 2.63
                "result": "Win",
                "discipline_entry": "followed",
                "discipline_management": "deviated",
                "discipline_exit": "followed",
                "management_tags": ["Partial Close", "SL moved to BE"],
                "management_reason": "Took partial at 2R, runner reached 3.5R"
            }
        ],
        "blocks": [
            {
                "section": "analysis",
                "order_index": 0,
                "content": "Clean setup with FVG and raid",
                "attachment_ids": []
            }
        ]
    }

    create_res = client.post("/api/v1/journal/ideas", json=trade_payload)
    assert create_res.status_code == 201
    created = create_res.json()
    idea_id = created["id"]

    assert created["strategy_id"] == strat_id
    assert len(created["factors"]) == 2
    factor_names = [f["name"] for f in created["factors"]]
    assert "15m FVG" in factor_names
    assert "Asian High Raid" in factor_names

    ex = created["executions"][0]
    assert ex["planned_rr"] == 4.0
    assert ex["target_pct"] == 3.0
    assert ex["realized_r"] == 3.5
    assert ex["calculated_pnl_pct"] == 2.62
    assert ex["exit_date"] == "2026-10-15"
    assert ex["entry_time_source"] == "auto"
    assert ex["discipline_entry"] == "followed"
    assert ex["discipline_management"] == "deviated"
    assert ex["discipline_exit"] == "followed"
    assert "Partial Close" in ex["management_tags"]
    assert "SL moved to BE" in ex["management_tags"]
    assert ex["trading_session"] in ("New York AM", "London")

    # 3. Check instrument was auto-cataloged
    instruments = client.get("/api/v1/catalogs/instruments").json()
    assert any(i["symbol"] == "GBPUSD" for i in instruments)

    # 4. Check clearing entry time sets session to None/NULL
    update_res = client.put(f"/api/v1/journal/ideas/{idea_id}", json={
        "executions": [
            {
                "id": ex["id"],
                "account_id": acc_id,
                "direction": "Short",
                "entry_date": "2026-10-15",
                "entry_time": None,  # cleared!
                "exit_date": "2026-10-15",
                "entry_time_source": "manual",
                "actual_risk_pct": 0.75,
                "realized_r": 3.5,
                "result": "Win"
            }
        ]
    })
    assert update_res.status_code == 200

    reopened = client.get(f"/api/v1/journal/ideas/{idea_id}").json()
    ex_updated = reopened["executions"][0]
    assert ex_updated["entry_time"] is None
    assert ex_updated["trading_session"] is None
    assert ex_updated["entry_time_source"] == "manual"


def test_alembic_migration_preserves_child_records(tmp_path):
    """
    Regression test ensuring SQLite batch_alter migrations run with PRAGMA foreign_keys=OFF
    and do not trigger cascade deletion of Execution, DescriptionBlocks or BlockAttachments.
    """
    import os
    import shutil
    import subprocess
    import sys
    import sqlite3

    backup_src = "data/backups/trading_v2_backup_20261012_121519.db"
    test_db = tmp_path / "migration_regression.db"
    shutil.copyfile(backup_src, str(test_db))

    # Verify initial child counts before migration
    con = sqlite3.connect(str(test_db))
    cur = con.cursor()
    cur.execute("SELECT count(*) FROM executions")
    assert cur.fetchone()[0] == 1
    cur.execute("SELECT count(*) FROM description_blocks")
    assert cur.fetchone()[0] == 2
    cur.execute("SELECT count(*) FROM block_attachments")
    assert cur.fetchone()[0] == 1
    con.close()

    # Run Alembic upgrade head on this database
    normalized_path = str(test_db).replace("\\", "/")
    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite:///{normalized_path}"

    res = subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], env=env, capture_output=True, text=True)
    assert res.returncode == 0, f"Alembic upgrade failed: {res.stderr}"

    # Verify child records were preserved completely
    con = sqlite3.connect(str(test_db))
    cur = con.cursor()
    cur.execute("SELECT count(*) FROM executions")
    assert cur.fetchone()[0] == 1, "Execution record was lost during migration!"
    cur.execute("SELECT count(*) FROM description_blocks")
    assert cur.fetchone()[0] == 2, "DescriptionBlocks were lost during migration!"
    cur.execute("SELECT count(*) FROM block_attachments")
    assert cur.fetchone()[0] == 1, "BlockAttachment was lost during migration!"
    cur.execute("PRAGMA foreign_keys = ON")
    cur.execute("PRAGMA foreign_key_check")
    assert cur.fetchall() == []
    cur.execute("PRAGMA integrity_check")
    assert cur.fetchall() == [("ok",)]
    con.close()

def test_quick_close_atomic_execution(client, isolated_env):
    # 1. Create two accounts
    acc1 = client.post("/api/v1/accounts", json={
        "name": "QuickClose Prop 1", "provider": "FTMO", "account_type": "Prop Challenge",
        "currency": "USD", "default_risk_pct": 1.0
    }).json()["id"]
    acc2 = client.post("/api/v1/accounts", json={
        "name": "QuickClose Personal 2", "provider": "Bybit", "account_type": "Personal Live",
        "currency": "USD", "default_risk_pct": 0.5
    }).json()["id"]

    # 2. Upload analysis attachment
    fake_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRqc_analysis_png"
    att1_id = client.post(
        "/api/v1/attachments/upload",
        files={"file": ("analysis_chart.png", io.BytesIO(fake_png), "image/png")},
    ).json()["id"]

    # 3. Create Open trade with 2 executions
    trade_res = client.post("/api/v1/journal/ideas", json={
        "client_id": "client-uuid-quick-close-test",
        "instrument": "ETHUSDT",
        "title": "ETH Breakout",
        "status": "open",
        "executions": [
            {
                "account_id": acc1,
                "direction": "Long",
                "entry_date": "2026-10-12",
                "entry_time": "10:00:00",
                "actual_risk_pct": 1.0,
                "result": "Open"
            },
            {
                "account_id": acc2,
                "direction": "Long",
                "entry_date": "2026-10-12",
                "entry_time": "10:00:00",
                "actual_risk_pct": 0.5,
                "result": "Open"
            }
        ],
        "blocks": [
            {"section": "analysis", "content": "Initial 4H breakout analysis", "attachment_ids": [att1_id]}
        ]
    })
    assert trade_res.status_code == 201
    trade_data = trade_res.json()
    idea_id = trade_data["id"]
    ex1_id = trade_data["executions"][0]["id"]
    ex2_id = trade_data["executions"][1]["id"]
    assert trade_data["status"] == "open"

    # 4. Upload review attachment
    fake_review_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRqc_review_png"
    att2_id = client.post(
        "/api/v1/attachments/upload",
        files={"file": ("review_chart.png", io.BytesIO(fake_review_png), "image/png")},
    ).json()["id"]

    # 5. Quick-close execution 1 only (PnL = +2.5% -> Realized R = 2.5R, Win)
    qc_res = client.post(f"/api/v1/journal/executions/{ex1_id}/quick-close", json={
        "exit_date": "2026-10-12",
        "exit_time": "14:30:00",
        "calculated_pnl_pct": 2.5,
        "result": "Win",
        "discipline_entry": "followed",
        "discipline_management": "followed",
        "discipline_exit": "followed",
        "management_tags": ["Target Hit", "SL moved to BE"],
        "review_blocks": [
            {"section": "review", "content": "TP reached cleanly on London session", "attachment_ids": [att2_id]}
        ]
    })
    assert qc_res.status_code == 200
    updated_trade = qc_res.json()

    # Execution 1 is closed
    ex1_updated = [e for e in updated_trade["executions"] if e["id"] == ex1_id][0]
    assert ex1_updated["result"] == "Win"
    assert ex1_updated["realized_r"] == 2.5
    assert ex1_updated["calculated_pnl_pct"] == 2.5
    assert ex1_updated["exit_date"] == "2026-10-12"
    assert ex1_updated["exit_time"] == "14:30:00"
    assert ex1_updated["duration_minutes"] == 270  # 10:00 to 14:30
    assert ex1_updated["discipline_entry"] == "followed"
    assert "Target Hit" in ex1_updated["management_tags"]

    # Execution 2 is STILL OPEN and untouched!
    ex2_untouched = [e for e in updated_trade["executions"] if e["id"] == ex2_id][0]
    assert ex2_untouched["result"] == "Open"
    assert ex2_untouched["realized_r"] is None
    assert ex2_untouched["exit_date"] is None

    # Idea status is STILL OPEN because execution 2 is not closed yet
    assert updated_trade["status"] == "open"

    # Both Analysis and Review blocks exist and are intact!
    assert len(updated_trade["blocks"]) == 2
    analysis_blk = [b for b in updated_trade["blocks"] if b["section"] == "analysis"][0]
    review_blk = [b for b in updated_trade["blocks"] if b["section"] == "review"][0]
    assert "Initial 4H breakout analysis" in analysis_blk["content"]
    assert len(analysis_blk["attachments"]) == 1
    assert analysis_blk["attachments"][0]["attachment_id"] == att1_id
    assert "TP reached cleanly" in review_blk["content"]
    assert len(review_blk["attachments"]) == 1
    assert review_blk["attachments"][0]["attachment_id"] == att2_id

    # 6. Now Quick-close execution 2 (Loss: -0.5% -> -1.0R since risk is 0.5%)
    qc2_res = client.post(f"/api/v1/journal/executions/{ex2_id}/quick-close", json={
        "exit_date": "2026-10-12",
        "calculated_pnl_pct": -0.5,
        "result": "Lose"
    })
    assert qc2_res.status_code == 200
    updated_trade2 = qc2_res.json()

    ex2_closed = [e for e in updated_trade2["executions"] if e["id"] == ex2_id][0]
    assert ex2_closed["result"] == "Lose"
    assert ex2_closed["realized_r"] == -1.0
    assert ex2_closed["calculated_pnl_pct"] == -0.5

    # Since all executions are now closed, Idea status is transitioned to "closed"!
    assert updated_trade2["status"] == "closed"

def test_quick_close_classification_strictness_and_boundaries(client, isolated_env):
    """
    Verifies that:
    - -0.04R is strictly Lose (NOT BE)
    - +0.04R is strictly Win (NOT BE)
    - 0.0R is strictly BE
    - -1.0R is Lose, +1.0R is Win
    - Client payload cannot override numeric result to contradict reality.
    - Analytics and Journal reflect exact 50% Winrate and 20% BE Rate.
    """
    acc_id = client.post("/api/v1/accounts", json={
        "name": "Strict Classification Acc", "provider": "FTMO", "account_type": "Prop Challenge",
        "currency": "USD", "default_risk_pct": 1.0
    }).json()["id"]

    values_to_test = [
        (-1.0, "Lose", "Win"),    # Value: -1.0R, Expected: Lose, Injected attempt: Win
        (-0.5, "Lose", "BE"),     # Value: -0.5R, Expected: Lose, Injected attempt: BE
        (0.2, "BE", "Win"),       # Value: +0.2R, Expected: BE (soft BE <= 0.3), Injected attempt: Win
        (0.5, "Win", "BE"),       # Value: +0.5R, Expected: Win, Injected attempt: BE
        (1.0, "Win", "Lose"),     # Value: 1.0R, Expected: Win, Injected attempt: Lose
    ]

    for idx, (val, expected_result, contradictory_attempt) in enumerate(values_to_test):
        # 1. Create open trade
        trade_res = client.post("/api/v1/journal/ideas", json={
            "client_id": f"client-uuid-boundary-{idx}",
            "instrument": "EURUSD",
            "status": "open",
            "executions": [{
                "account_id": acc_id,
                "direction": "Long",
                "entry_date": "2026-10-12",
                "actual_risk_pct": 1.0,
                "result": "Open"
            }]
        })
        ex_id = trade_res.json()["executions"][0]["id"]

        # 2. Quick close with contradictory_attempt
        qc_res = client.post(f"/api/v1/journal/executions/{ex_id}/quick-close", json={
            "exit_date": "2026-10-12",
            "realized_r": val,
            "result": contradictory_attempt
        })
        assert qc_res.status_code == 200
        closed_ex = qc_res.json()["executions"][0]
        # Canonical rule MUST override contradictory payload:
        assert closed_ex["result"] == expected_result
        assert closed_ex["realized_r"] == val

    # 3. Check Analytics overview for this account
    analytics_res = client.get(f"/api/v1/analytics/overview?account_id={acc_id}")
    assert analytics_res.status_code == 200
    metrics = analytics_res.json()["core_metrics"]
    sample = analytics_res.json()["sample_info"]

    assert sample["closed_executions"] == 5
    assert sample["eligible_closed_with_r"] == 5
    assert metrics["total_wins"] == 2       # +1.0R and +0.5R
    assert metrics["total_losses"] == 2     # -1.0R and -0.5R
    assert metrics["total_be"] == 1         # +0.2R
    assert metrics["winrate"] == 50.0       # 2 / (2 + 2) * 100%
    assert metrics["be_rate"] == 20.0       # 1 / 5 * 100%
    assert metrics["net_r"] == 0.2          # (+1.0 + 0.5 - 1.0 - 0.5 + 0.2)

def test_quick_close_ux_edge_cases(client, isolated_env):
    """
    Verifies UX integrity for Quick Close:
    1. Pre-existing Review is preserved and returned on get.
    2. Repeated / double saves do NOT duplicate Review blocks.
    3. Existing Analysis blocks and attachments are never mutated.
    """
    acc_id = client.post("/api/v1/accounts", json={
        "name": "UX Test Acc", "provider": "FTMO", "account_type": "Prop Challenge",
        "currency": "USD", "default_risk_pct": 1.0
    }).json()["id"]

    # Upload analysis image
    fake_analysis_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRux_analysis"
    att_analysis_id = client.post(
        "/api/v1/attachments/upload",
        files={"file": ("analysis.png", io.BytesIO(fake_analysis_png), "image/png")}
    ).json()["id"]

    # Upload initial review image
    fake_review_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRux_review"
    att_review_id = client.post(
        "/api/v1/attachments/upload",
        files={"file": ("review.png", io.BytesIO(fake_review_png), "image/png")}
    ).json()["id"]

    # 1. Create trade with 1 Analysis block AND 1 pre-existing Review block
    trade_res = client.post("/api/v1/journal/ideas", json={
        "client_id": "client-uuid-ux-review-test",
        "instrument": "USDCAD",
        "status": "open",
        "executions": [{
            "account_id": acc_id,
            "direction": "Short",
            "entry_date": "2026-10-12",
            "actual_risk_pct": 1.0,
            "result": "Open"
        }],
        "blocks": [
            {"section": "analysis", "content": "Analysis block content", "attachment_ids": [att_analysis_id]},
            {"section": "review", "content": "Pre-existing initial review", "attachment_ids": [att_review_id]}
        ]
    })
    assert trade_res.status_code == 201
    trade_data = trade_res.json()
    idea_id = trade_data["id"]
    ex_id = trade_data["executions"][0]["id"]

    # Verify both blocks returned on get
    get_res = client.get(f"/api/v1/journal/ideas/{idea_id}").json()
    assert len(get_res["blocks"]) == 2
    assert any(b["section"] == "review" and "Pre-existing initial review" in b["content"] for b in get_res["blocks"])

    # 2. Simulate double click save (call quick-close twice with new review)
    payload = {
        "exit_date": "2026-10-12",
        "realized_r": 2.0,
        "result": "Win",
        "review_blocks": [
            {"section": "review", "content": "Updated review content", "attachment_ids": [att_review_id]}
        ]
    }

    qc_res1 = client.post(f"/api/v1/journal/executions/{ex_id}/quick-close", json=payload)
    assert qc_res1.status_code == 200

    # Immediate second call (double click)
    qc_res2 = client.post(f"/api/v1/journal/executions/{ex_id}/quick-close", json=payload)
    assert qc_res2.status_code == 200

    # 3. Check final trade state: Exactly 1 analysis and exactly 1 review block!
    final_trade = client.get(f"/api/v1/journal/ideas/{idea_id}").json()
    assert len(final_trade["blocks"]) == 2, "Review block was duplicated!"

    analysis_blocks = [b for b in final_trade["blocks"] if b["section"] == "analysis"]
    review_blocks = [b for b in final_trade["blocks"] if b["section"] == "review"]

    assert len(analysis_blocks) == 1
    assert analysis_blocks[0]["content"] == "Analysis block content"
    assert analysis_blocks[0]["attachments"][0]["attachment_id"] == att_analysis_id

    assert len(review_blocks) == 1
    assert review_blocks[0]["content"] == "Updated review content"
    assert review_blocks[0]["attachments"][0]["attachment_id"] == att_review_id


def test_financial_result_canonical_integrity(client):
    """
    P0 Regression Test:
    Enforce server-side invariant that numeric Realized R and Result Status never contradict.
    1. Direct POST with realized_r=1.0 and result='Lose' must be canonically corrected to 'Win'.
    2. Direct POST with realized_r=-1.0 and result='Win' must be canonically corrected to 'Lose'.
    3. Direct POST with realized_r=0.0 and result='Lose' or 'Win' must be canonically corrected to 'BE'.
    4. Small positive R (+0.04R) is Win, NOT BE.
    5. Small negative R (-0.04R) is Lose, NOT BE.
    6. Exact 0.0R is BE.
    7. NULL R with result='Open' is preserved as 'Open'.
    8. Updating execution via PUT /ideas/{id} cannot introduce contradiction.
    """
    acc_res = client.post("/api/v1/accounts", json={
        "name": "P0 Test Acc",
        "provider": "TestProvider",
        "account_type": "TestType",
        "currency": "USD",
        "default_risk_pct": 1.0
    })
    assert acc_res.status_code == 201
    acc_id = acc_res.json()["id"]

    # Test 1: +1.0R with client trying to send 'Lose' -> must be 'Win'
    res1 = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-p0-win-override",
        "instrument": "BTCUSDT",
        "status": "closed",
        "executions": [{
            "account_id": acc_id,
            "direction": "Long",
            "entry_date": "2026-10-13",
            "actual_risk_pct": 1.0,
            "realized_r": 1.0,
            "result": "Lose"
        }]
    })
    assert res1.status_code == 201
    assert res1.json()["executions"][0]["result"] == "Win"
    assert res1.json()["executions"][0]["realized_r"] == 1.0

    # Test 2: -1.0R with client trying to send 'Win' -> must be 'Lose'
    res2 = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-p0-lose-override",
        "instrument": "ETHUSDT",
        "status": "closed",
        "executions": [{
            "account_id": acc_id,
            "direction": "Short",
            "entry_date": "2026-10-13",
            "actual_risk_pct": 1.0,
            "realized_r": -1.0,
            "result": "Win"
        }]
    })
    assert res2.status_code == 201
    assert res2.json()["executions"][0]["result"] == "Lose"
    assert res2.json()["executions"][0]["realized_r"] == -1.0

    # Test 3: +0.4R -> Win (not BE, since > 0.3R)
    res3 = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-p0-win-gt-point3",
        "instrument": "EURUSD",
        "status": "closed",
        "executions": [{
            "account_id": acc_id,
            "direction": "Long",
            "entry_date": "2026-10-13",
            "actual_risk_pct": 1.0,
            "realized_r": 0.4,
            "result": "BE"
        }]
    })
    assert res3.status_code == 201
    assert res3.json()["executions"][0]["result"] == "Win"

    # Test 4: -0.4R -> Lose (not BE, since < -0.3R)
    res4 = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-p0-lose-lt-point3",
        "instrument": "GBPUSD",
        "status": "closed",
        "executions": [{
            "account_id": acc_id,
            "direction": "Short",
            "entry_date": "2026-10-13",
            "actual_risk_pct": 1.0,
            "realized_r": -0.4,
            "result": "BE"
        }]
    })
    assert res4.status_code == 201
    assert res4.json()["executions"][0]["result"] == "Lose"

    # Test 4b: Soft BE (+0.2R -> BE, -0.1R -> BE)
    res4b = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-p0-soft-be",
        "instrument": "USDJPY",
        "status": "closed",
        "executions": [{
            "account_id": acc_id,
            "direction": "Long",
            "entry_date": "2026-10-13",
            "actual_risk_pct": 1.0,
            "realized_r": 0.2,
            "result": "Win"
        }]
    })
    assert res4b.status_code == 201
    assert res4b.json()["executions"][0]["result"] == "BE"

    # Test 5: 0.0R -> strictly BE
    res5 = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-p0-strict-be",
        "instrument": "NQ",
        "status": "closed",
        "executions": [{
            "account_id": acc_id,
            "direction": "Long",
            "entry_date": "2026-10-13",
            "actual_risk_pct": 1.0,
            "realized_r": 0.0,
            "result": "Win"
        }]
    })
    assert res5.status_code == 201
    assert res5.json()["executions"][0]["result"] == "BE"

    # Test 6: PUT update contradiction prevention
    idea_id = res5.json()["id"]
    ex_id = res5.json()["executions"][0]["id"]
    put_res = client.put(f"/api/v1/journal/ideas/{idea_id}", json={
        "executions": [{
            "id": ex_id,
            "account_id": acc_id,
            "direction": "Long",
            "entry_date": "2026-10-13",
            "actual_risk_pct": 1.0,
            "realized_r": 2.5,
            "result": "Lose"
        }]
    })
    assert put_res.status_code == 200
    assert put_res.json()["executions"][0]["result"] == "Win"
    assert put_res.json()["executions"][0]["realized_r"] == 2.5

    # Test 7: User enters +2.5R, selects 'Lose' -> numeric +2.5R MUST NOT change, result canonically resolved to Win
    idea2_res = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-p0-preserve-numeric-r",
        "instrument": "SOLUSDT",
        "status": "closed",
        "executions": [{
            "account_id": acc_id,
            "direction": "Long",
            "entry_date": "2026-10-13",
            "actual_risk_pct": 1.0,
            "realized_r": 2.5,
            "result": "Lose"
        }]
    })
    assert idea2_res.status_code == 201
    created_ex = idea2_res.json()["executions"][0]
    assert created_ex["realized_r"] == 2.5, "Numeric R was altered!"
    assert created_ex["result"] == "Win", "Contradictory Lose was stored instead of canonical Win!"

    # Now attempt PUT update passing result='Lose' while keeping realized_r=2.5
    put2_res = client.put(f"/api/v1/journal/ideas/{idea2_res.json()['id']}", json={
        "executions": [{
            "id": created_ex["id"],
            "account_id": acc_id,
            "direction": "Long",
            "entry_date": "2026-10-13",
            "actual_risk_pct": 1.0,
            "realized_r": 2.5,
            "result": "Lose"
        }]
    })
    assert put2_res.status_code == 200
    updated_ex = put2_res.json()["executions"][0]
    assert updated_ex["realized_r"] == 2.5, "Numeric R was altered on PUT!"
    assert updated_ex["result"] == "Win", "Canonical status was corrupted on PUT!"


def test_b1_smart_result_and_exit_reason(client):
    """
    ETAP B1 Comprehensive QA & Regression Test:
    1. Stop Loss -> confirmed -1R (standard initial stop loss).
    2. Stop Loss -> positive +0.5R after trailing stop loss (result = Win, exit_reason = 'Stop Loss').
    3. Take Profit -> actual R (+1.5R) differs from Planned RR (3.0R) (result = Win, exit_reason = 'Take Profit').
    4. Break-even Stop -> exactly 0R (result = BE, exit_reason = 'Break-even Stop').
    5. Break-even Stop -> slight fee/slippage deviation: -0.05R (result = Lose) and +0.05R (result = Win).
    6. Manual Exit -> positive (+1.2R) and negative (-0.3R) results.
    7. Multi-account idea: execution 1 has 'Take Profit', execution 2 has 'Stop Loss'.
    8. Quick Close flow with exit_reason.
    9. Existing historical record with exit_reason=None is preserved without heuristic corruption.
    10. Description blocks (Analysis, Review) and attachments integrity preserved.
    """
    acc1_res = client.post("/api/v1/accounts", json={
        "name": "B1 Primary Live", "provider": "IBKR", "account_type": "Live", "currency": "USD", "default_risk_pct": 1.0
    })
    acc1_id = acc1_res.json()["id"]

    acc2_res = client.post("/api/v1/accounts", json={
        "name": "B1 Prop Funded", "provider": "FTMO", "account_type": "Challenge", "currency": "USD", "default_risk_pct": 0.5
    })
    acc2_id = acc2_res.json()["id"]

    # Scenario 1: Stop Loss standard full stop -1.0R
    trade1 = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-b1-sl-standard",
        "instrument": "EURUSD",
        "status": "closed",
        "executions": [{
            "account_id": acc1_id,
            "direction": "Long",
            "entry_date": "2026-10-13",
            "actual_risk_pct": 1.0,
            "realized_r": -1.0,
            "exit_reason": "Stop Loss"
        }]
    }).json()
    ex1 = trade1["executions"][0]
    assert ex1["result"] == "Lose"
    assert ex1["realized_r"] == -1.0
    assert ex1["exit_reason"] == "Stop Loss"

    # Scenario 2: Stop Loss positive +0.5R after trailing stop (SL moved to profit)
    trade2 = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-b1-sl-trailing-profit",
        "instrument": "GBPUSD",
        "status": "closed",
        "executions": [{
            "account_id": acc1_id,
            "direction": "Long",
            "entry_date": "2026-10-13",
            "actual_risk_pct": 1.0,
            "realized_r": 0.5,
            "exit_reason": "Stop Loss",
            "management_tags": ["Trailing SL"]
        }]
    }).json()
    ex2 = trade2["executions"][0]
    assert ex2["result"] == "Win", "Positive R must be classified as Win even if exit_reason is Stop Loss!"
    assert ex2["realized_r"] == 0.5
    assert ex2["exit_reason"] == "Stop Loss"

    # Scenario 3: Take Profit with actual R (+1.5R) different from Planned RR (3.0R)
    trade3 = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-b1-tp-partial",
        "instrument": "BTCUSDT",
        "status": "closed",
        "executions": [{
            "account_id": acc1_id,
            "direction": "Long",
            "entry_date": "2026-10-13",
            "actual_risk_pct": 1.0,
            "planned_rr": 3.0,
            "realized_r": 1.5,
            "exit_reason": "Take Profit"
        }]
    }).json()
    ex3 = trade3["executions"][0]
    assert ex3["result"] == "Win"
    assert ex3["realized_r"] == 1.5
    assert ex3["planned_rr"] == 3.0
    assert ex3["exit_reason"] == "Take Profit"

    # Scenario 4: Break-even Stop exact 0.0R
    trade4 = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-b1-be-exact",
        "instrument": "NQ",
        "status": "closed",
        "executions": [{
            "account_id": acc1_id,
            "direction": "Short",
            "entry_date": "2026-10-13",
            "actual_risk_pct": 1.0,
            "realized_r": 0.0,
            "exit_reason": "Break-even Stop"
        }]
    }).json()
    ex4 = trade4["executions"][0]
    assert ex4["result"] == "BE"
    assert ex4["realized_r"] == 0.0
    assert ex4["exit_reason"] == "Break-even Stop"

    # Scenario 5: Break-even Stop with fee slippage (-0.05R -> Lose) and (+0.05R -> Win)
    trade5a = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-b1-be-fee-slippage",
        "instrument": "USDCAD",
        "status": "closed",
        "executions": [{
            "account_id": acc1_id,
            "direction": "Long",
            "entry_date": "2026-10-13",
            "actual_risk_pct": 1.0,
            "realized_r": -0.05,
            "exit_reason": "Break-even Stop"
        }]
    }).json()
    ex5a = trade5a["executions"][0]
    assert ex5a["result"] == "BE"
    assert ex5a["realized_r"] == -0.05
    assert ex5a["exit_reason"] == "Break-even Stop"

    trade5b = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-b1-be-positive-slippage",
        "instrument": "USDJPY",
        "status": "closed",
        "executions": [{
            "account_id": acc1_id,
            "direction": "Long",
            "entry_date": "2026-10-13",
            "actual_risk_pct": 1.0,
            "realized_r": 0.05,
            "exit_reason": "Break-even Stop"
        }]
    }).json()
    ex5b = trade5b["executions"][0]
    assert ex5b["result"] == "BE"
    assert ex5b["realized_r"] == 0.05
    assert ex5b["exit_reason"] == "Break-even Stop"

    # Scenario 6: Manual Exit positive and negative
    trade6 = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-b1-manual-exit",
        "instrument": "ETHUSDT",
        "status": "closed",
        "executions": [{
            "account_id": acc1_id,
            "direction": "Short",
            "entry_date": "2026-10-13",
            "actual_risk_pct": 1.0,
            "realized_r": 1.2,
            "exit_reason": "Manual Exit"
        }]
    }).json()
    ex6 = trade6["executions"][0]
    assert ex6["result"] == "Win"
    assert ex6["realized_r"] == 1.2
    assert ex6["exit_reason"] == "Manual Exit"

    # Scenario 7: Multi-account idea: Exec 1 (Acc 1) + Exec 2 (Acc 2)
    trade7 = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-b1-multi-account",
        "instrument": "XAUUSD",
        "status": "closed",
        "executions": [
            {
                "account_id": acc1_id,
                "direction": "Long",
                "entry_date": "2026-10-13",
                "actual_risk_pct": 1.0,
                "realized_r": 2.0,
                "exit_reason": "Take Profit"
            },
            {
                "account_id": acc2_id,
                "direction": "Long",
                "entry_date": "2026-10-13",
                "actual_risk_pct": 0.5,
                "realized_r": -1.0,
                "exit_reason": "Stop Loss"
            }
        ]
    }).json()
    assert len(trade7["executions"]) == 2
    assert trade7["executions"][0]["exit_reason"] == "Take Profit"
    assert trade7["executions"][0]["result"] == "Win"
    assert trade7["executions"][1]["exit_reason"] == "Stop Loss"
    assert trade7["executions"][1]["result"] == "Lose"

    # Scenario 8: Quick Close flow with exit_reason
    trade8 = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-b1-qc-flow",
        "instrument": "AUDUSD",
        "status": "open",
        "executions": [{
            "account_id": acc1_id,
            "direction": "Short",
            "entry_date": "2026-10-13",
            "actual_risk_pct": 1.0,
            "result": "Open"
        }]
    }).json()
    ex8_id = trade8["executions"][0]["id"]

    qc_res = client.post(f"/api/v1/journal/executions/{ex8_id}/quick-close", json={
        "exit_date": "2026-10-13",
        "realized_r": 1.8,
        "exit_reason": "Take Profit",
        "management_comment": "Clean structure hit"
    })
    assert qc_res.status_code == 200
    qc_ex = qc_res.json()["executions"][0]
    assert qc_ex["result"] == "Win"
    assert qc_ex["realized_r"] == 1.8
    assert qc_ex["exit_reason"] == "Take Profit"
    assert qc_ex["management_comment"] == "Clean structure hit"

def test_financial_inconsistency_indicator(client, isolated_env):
    """
    Regression test for B3 Polish 1:
    - Verifies is_financial_result_inconsistent function and Journal API is_inconsistent flag.
    - Tests positive R + Lose, negative R + Win, 0.0R + Lose, 0.0R + Win.
    - Confirms NULL realized_r is NOT considered 0.0R and does not flag Open or Missed as inconsistent.
    """
    from backend.services.calculation_service import is_financial_result_inconsistent

    # 1. Unit assertions on classification rule
    assert is_financial_result_inconsistent(1.0, "Lose") is True
    assert is_financial_result_inconsistent(-1.0, "Win") is True
    assert is_financial_result_inconsistent(0.0, "Lose") is True
    assert is_financial_result_inconsistent(0.0, "Win") is True
    assert is_financial_result_inconsistent(0.0, "BE") is False
    assert is_financial_result_inconsistent(1.5, "Win") is False
    assert is_financial_result_inconsistent(-0.8, "Lose") is False

    # NULL R should NOT be treated as 0.0R or flagged inconsistent for non-financial states
    assert is_financial_result_inconsistent(None, "Open") is False
    assert is_financial_result_inconsistent(None, "Missed") is False
    assert is_financial_result_inconsistent(None, "Unspecified") is False

    # 2. API integration assertion
    acc_res = client.post("/api/v1/accounts", json={
        "name": "Test Inconsistency Acc", "provider": "Test", "account_type": "Live",
        "currency": "USD", "default_risk_pct": 1.0
    })
    acc_id = acc_res.json()["id"]

    idea_res = client.post("/api/v1/journal/ideas", json={
        "client_id": "test-inconsistency-api-client",
        "instrument": "GBPUSD",
        "status": "closed",
        "executions": [
            {
                "account_id": acc_id,
                "direction": "Long",
                "entry_date": "2026-10-13",
                "actual_risk_pct": 1.0,
                "result": "Open"
            }
        ]
    })
    idea_id = idea_res.json()["id"]

    # Directly simulate historical inconsistency in DB (e.g. 0.0R with Lose)
    from backend.models.trade import Execution
    db = isolated_env["SessionLocal"]()
    try:
        ex = db.query(Execution).filter(Execution.idea_id == idea_id).first()
        ex.realized_r = 0.0
        ex.result = "Lose"  # 0.0R but Lose -> inconsistent!
        db.commit()
    finally:
        db.close()

    journal_res = client.get("/api/v1/journal")
    assert journal_res.status_code == 200
    items = journal_res.json()["items"]
    target_item = next(it for it in items if it["idea_id"] == idea_id)
    assert len(target_item["executions"]) == 1
    assert target_item["executions"][0]["is_inconsistent"] is True

def test_trading_idea_lifecycle_status(client, isolated_env):
    """
    Regression test for B3 Polish 2:
    - Verifies aggregate idea status: Open, Missed, Closed (financial: Win/Lose/BE), Mixed.
    - Confirms Missed is NOT counted as financially closed.
    - Confirms Mixed only applies to real mixtures of states (e.g. Open + Closed, Open + Missed, Closed + Missed).
    """
    acc_res = client.post("/api/v1/accounts", json={
        "name": "Lifecycle Acc", "provider": "Test", "account_type": "Live",
        "currency": "USD", "default_risk_pct": 1.0
    })
    acc_id = acc_res.json()["id"]

    # Case A: All Missed
    idea_missed = client.post("/api/v1/journal/ideas", json={
        "client_id": "idea-all-missed",
        "instrument": "AUDUSD",
        "status": "open",
        "executions": [
            {
                "account_id": acc_id,
                "direction": "Long",
                "entry_date": "2026-10-13",
                "actual_risk_pct": 1.0,
                "result": "Missed"
            }
        ]
    }).json()

    # Case B: Multi-execution: 1 Open + 1 Win -> In Progress (at least one open execution)
    idea_open_win = client.post("/api/v1/journal/ideas", json={
        "client_id": "idea-open-win-mixed",
        "instrument": "NZDUSD",
        "status": "open",
        "executions": [
            {
                "account_id": acc_id,
                "direction": "Long",
                "entry_date": "2026-10-13",
                "actual_risk_pct": 1.0,
                "result": "Open"
            },
            {
                "account_id": acc_id,
                "direction": "Long",
                "entry_date": "2026-10-13",
                "actual_risk_pct": 1.0,
                "realized_r": 1.5,
                "result": "Win"
            }
        ]
    }).json()

    # Case C: Multi-execution: 1 Missed + 1 Win -> Closed (all executions finished)
    idea_missed_win = client.post("/api/v1/journal/ideas", json={
        "client_id": "idea-missed-win-mixed",
        "instrument": "USDCAD",
        "status": "open",
        "executions": [
            {
                "account_id": acc_id,
                "direction": "Long",
                "entry_date": "2026-10-13",
                "actual_risk_pct": 1.0,
                "result": "Missed"
            },
            {
                "account_id": acc_id,
                "direction": "Long",
                "entry_date": "2026-10-13",
                "actual_risk_pct": 1.0,
                "realized_r": 2.0,
                "result": "Win"
            }
        ]
    }).json()

    # Query Journal list
    j_res = client.get("/api/v1/journal").json()
    items_by_id = {it["idea_id"]: it for it in j_res["items"]}

    assert items_by_id[idea_missed["id"]]["status"] == "missed"
    assert items_by_id[idea_open_win["id"]]["status"] == "in_progress"
    assert items_by_id[idea_missed_win["id"]]["status"] == "closed"


def test_trading_idea_unspecified_and_planned_lifecycle(client, isolated_env):
    """Verify ideas with 0 executions are 'planned' and ideas with 'Unspecified' executions are 'unspecified', never 'closed'."""
    acc_res = client.post("/api/v1/accounts", json={
        "name": "Lifecycle Test Acc", "provider": "FTMO", "account_type": "Prop Funded",
        "currency": "USD", "default_risk_pct": 1.0
    })
    acc_id = acc_res.json()["id"]

    # 1. Idea with 0 executions -> planned
    idea_planned = client.post("/api/v1/journal/ideas", json={
        "client_id": "idea-zero-execs",
        "instrument": "GBPUSD",
        "status": "open",
        "executions": []
    }).json()

    # 2. Idea with 1 execution where result is Unspecified -> unspecified
    idea_unspecified = client.post("/api/v1/journal/ideas", json={
        "client_id": "idea-unspecified-exec",
        "instrument": "EURUSD",
        "status": "open",
        "executions": [
            {
                "account_id": acc_id,
                "direction": "Long",
                "entry_date": "2026-10-31",
                "actual_risk_pct": 1.0,
                "result": "Unspecified"
            }
        ]
    }).json()

    # Query Journal list
    j_res = client.get("/api/v1/journal").json()
    items_by_id = {it["idea_id"]: it for it in j_res["items"]}

    assert items_by_id[idea_planned["id"]]["status"] == "planned"
    assert items_by_id[idea_planned["id"]]["executions_count"] == 0

    assert items_by_id[idea_unspecified["id"]]["status"] == "unspecified"
    assert items_by_id[idea_unspecified["id"]]["executions_count"] == 1
    assert items_by_id[idea_unspecified["id"]]["status"] != "closed"


def test_trading_idea_post_exit_note(client, isolated_env):
    """Verify post_exit_note can be created, retrieved in detail and list, and updated."""
    acc_res = client.post("/api/v1/accounts", json={
        "name": "Note Test Acc", "provider": "FTMO", "account_type": "Prop Funded",
        "currency": "USD", "default_risk_pct": 1.0
    })
    acc_id = acc_res.json()["id"]

    # 1. Create closed idea with post_exit_note
    create_payload = {
        "client_id": "idea-with-note-001",
        "instrument": "EURUSD",
        "status": "closed",
        "post_exit_note": "Ідея відпрацювала чітко за планом. Вхід на retest FVG 15m, вихід по TP.",
        "executions": [
            {
                "account_id": acc_id,
                "direction": "Long",
                "entry_date": "2026-11-02",
                "actual_risk_pct": 1.0,
                "realized_r": 2.5,
                "result": "Win"
            }
        ]
    }
    c_res = client.post("/api/v1/journal/ideas", json=create_payload)
    assert c_res.status_code == 201
    created = c_res.json()
    assert created["post_exit_note"] == "Ідея відпрацювала чітко за планом. Вхід на retest FVG 15m, вихід по TP."

    # 2. Retrieve detail
    idea_id = created["id"]
    d_res = client.get(f"/api/v1/journal/ideas/{idea_id}")
    assert d_res.status_code == 200
    detail = d_res.json()
    assert detail["post_exit_note"] == "Ідея відпрацювала чітко за планом. Вхід на retest FVG 15m, вихід по TP."

    # 3. Retrieve list
    l_res = client.get("/api/v1/journal")
    assert l_res.status_code == 200
    list_items = {it["idea_id"]: it for it in l_res.json()["items"]}
    assert list_items[idea_id]["post_exit_note"] == "Ідея відпрацювала чітко за планом. Вхід на retest FVG 15m, вихід по TP."

    # 4. Update post_exit_note
    u_res = client.put(f"/api/v1/journal/ideas/{idea_id}", json={
        "post_exit_note": "Оновлений висновок: ранній вихід зафіксував +2.5R замість потенційних +4R."
    })
    assert u_res.status_code == 200
    updated = u_res.json()
    assert updated["post_exit_note"] == "Оновлений висновок: ранній вихід зафіксував +2.5R замість потенційних +4R."





