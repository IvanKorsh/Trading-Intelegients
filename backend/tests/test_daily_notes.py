import pytest
from datetime import date
from backend.models.daily_note import DailyTradingNote
from backend.models.trade import TradingIdea, Execution
from backend.models.account import Account


def test_daily_notes_crud_and_idempotency(client, db_session):
    # Seed an account and sample executions for testing day_stats calculation
    acc = Account(
        name="Test FTMO Account",
        provider="FTMO",
        account_type="prop_challenge",
        initial_balance=100000.0,
        currency="USD"
    )
    db_session.add(acc)
    db_session.commit()
    db_session.refresh(acc)

    # Native idea + executions on 2026-10-26
    idea1 = TradingIdea(
        client_id="native-idea-001",
        instrument="EURUSD",
        instrument_category="Forex",
        status="closed"
    )
    db_session.add(idea1)
    db_session.commit()
    db_session.refresh(idea1)

    ex1 = Execution(
        idea_id=idea1.id,
        account_id=acc.id,
        direction="Long",
        entry_date=date(2026, 10, 26),
        exit_date=date(2026, 10, 26),
        actual_risk_pct=1.0,
        realized_r=1.5,
        result="Win"
    )
    ex2 = Execution(
        idea_id=idea1.id,
        account_id=acc.id,
        direction="Short",
        entry_date=date(2026, 10, 26),
        exit_date=date(2026, 10, 26),
        actual_risk_pct=1.0,
        realized_r=-1.0,
        result="Lose"
    )
    db_session.add_all([ex1, ex2])
    db_session.commit()

    # 1. Day with executions (2026-10-26)
    # Check 404 when note does not exist yet
    res_get = client.get("/api/v1/daily-notes/2026-10-26")
    assert res_get.status_code == 404

    # Create note
    uk_text = "Сьогодні дисципліна була на висоті, зафіксував +0.5R сумарно. Завтра не поспішати."
    res_put = client.put("/api/v1/daily-notes/2026-10-26", json={"content": uk_text})
    assert res_put.status_code == 200
    data = res_put.json()
    assert data["note_date"] == "2026-10-26"
    assert data["content"] == uk_text
    assert data["day_stats"] is not None
    assert data["day_stats"]["net_r"] == 0.5  # 1.5 + (-1.0) = 0.5
    assert data["day_stats"]["trades_count"] == 2
    assert data["day_stats"]["wins"] == 1
    assert data["day_stats"]["losses"] == 1

    # 2. Re-edit same note (Idempotent update, no duplicates)
    uk_text_edited = uk_text + " Додатковий коментар увечері."
    res_put2 = client.put("/api/v1/daily-notes/2026-10-26", json={"content": uk_text_edited})
    assert res_put2.status_code == 200
    data2 = res_put2.json()
    assert data2["id"] == data["id"]
    assert data2["content"] == uk_text_edited

    # Verify in DB directly that there is only 1 record
    count = db_session.query(DailyTradingNote).filter(DailyTradingNote.note_date == date(2026, 10, 26)).count()
    assert count == 1

    # 3. Create note on day WITHOUT executions (2026-10-25)
    no_trade_text = "Вихідний день. Жодних угод не відкривав, аналізував графіки."
    res_put_empty_day = client.put("/api/v1/daily-notes/2026-10-25", json={"content": no_trade_text})
    assert res_put_empty_day.status_code == 200
    data_empty = res_put_empty_day.json()
    assert data_empty["note_date"] == "2026-10-25"
    assert data_empty["content"] == no_trade_text
    assert data_empty["day_stats"]["trades_count"] == 0
    assert data_empty["day_stats"]["net_r"] == 0.0

    # 4. List notes by month (2026-10)
    res_list = client.get("/api/v1/daily-notes?month=2026-10")
    assert res_list.status_code == 200
    list_data = res_list.json()
    assert list_data["total"] == 2
    # Reverse chronological check
    assert list_data["items"][0]["note_date"] == "2026-10-26"
    assert list_data["items"][1]["note_date"] == "2026-10-25"

    # 5. Search notes by text
    res_search = client.get("/api/v1/daily-notes?search=дисципліна")
    assert res_search.status_code == 200
    search_data = res_search.json()
    assert search_data["total"] == 1
    assert search_data["items"][0]["note_date"] == "2026-10-26"

    # 6. Delete note
    res_del = client.delete("/api/v1/daily-notes/2026-10-25")
    assert res_del.status_code == 200
    res_get_del = client.get("/api/v1/daily-notes/2026-10-25")
    assert res_get_del.status_code == 404
