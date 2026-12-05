import io
from datetime import datetime, timedelta
from backend.models.trade import Attachment
from backend.services.media_service import cleanup_orphaned_attachments

def test_draft_lifecycle_and_protection(client, db_session):
    # 1. Upload attachment linked to draft
    dummy_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRtest_draft_protection"
    res = client.post(
        "/api/v1/attachments/upload",
        files={"file": ("draft_chart.png", io.BytesIO(dummy_png), "image/png")},
        data={"draft_id": "draft-101"}
    )
    assert res.status_code == 201
    att_id = res.json()["id"]

    # 2. Save Draft
    payload = {
        "draft_id": "draft-101",
        "payload": {
            "instrument": "EURUSD",
            "direction": "Long",
            "actual_risk_pct": 0.5,
            "blocks": [{"content": "HTF liquidity sweep", "attachment_ids": [att_id]}]
        },
        "attachment_ids": [att_id]
    }
    res = client.post("/api/v1/journal/drafts", json=payload)
    assert res.status_code == 200
    assert res.json()["draft_id"] == "draft-101"

    # 3. Fetch Draft
    res = client.get("/api/v1/journal/drafts/draft-101")
    assert res.status_code == 200
    data = res.json()
    assert data["payload"]["instrument"] == "EURUSD"
    assert att_id in data["attachment_ids"]

    # 4. Backdate attachment: verify draft attachment is NOT deleted even after 50 hours!
    att = db_session.query(Attachment).filter(Attachment.id == att_id).first()
    att.created_at = datetime.now() - timedelta(hours=50)
    db_session.commit()

    deleted = cleanup_orphaned_attachments(db_session, older_than_hours=48)
    assert deleted == 0  # Protected by draft!
    assert db_session.query(Attachment).filter(Attachment.id == att_id).first() is not None

    # 5. Delete Draft
    res = client.delete("/api/v1/journal/drafts/draft-101")
    assert res.status_code == 204
