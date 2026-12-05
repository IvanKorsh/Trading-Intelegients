import io
from datetime import datetime, timedelta
from backend.models.trade import Attachment
from backend.services.media_service import cleanup_orphaned_attachments

def test_upload_and_deduplication(client, isolated_env):
    dummy_png_1 = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRtest_image_bytes_1"
    
    # 1. First upload
    res = client.post(
        "/api/v1/attachments/upload",
        files={"file": ("chart1.png", io.BytesIO(dummy_png_1), "image/png")},
        data={"draft_id": "draft-uuid-1"}
    )
    assert res.status_code == 201
    data1 = res.json()
    assert data1["is_new"] is True
    att_id_1 = data1["id"]

    # 2. Upload identical image (deduplication check)
    res = client.post(
        "/api/v1/attachments/upload",
        files={"file": ("chart1_duplicate.png", io.BytesIO(dummy_png_1), "image/png")},
        data={"draft_id": "draft-uuid-2"}
    )
    assert res.status_code == 201
    data2 = res.json()
    assert data2["is_new"] is False
    assert data2["id"] == att_id_1
    assert data2["file_hash"] == data1["file_hash"]

    # 3. Retrieve binary
    res = client.get(f"/api/v1/attachments/{att_id_1}")
    assert res.status_code == 200
    assert res.content == dummy_png_1

def test_safe_orphan_cleanup(client, db_session):
    dummy_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRtest_orphan"
    res = client.post(
        "/api/v1/attachments/upload",
        files={"file": ("orphan.png", io.BytesIO(dummy_png), "image/png")}
    )
    assert res.status_code == 201
    att_id = res.json()["id"]

    # Recent attachment (<48h) should NOT be cleaned up
    deleted = cleanup_orphaned_attachments(db_session, older_than_hours=48)
    assert deleted == 0
    assert db_session.query(Attachment).filter(Attachment.id == att_id).first() is not None

    # Manually backdate created_at to 50 hours ago to test threshold
    att = db_session.query(Attachment).filter(Attachment.id == att_id).first()
    att.created_at = datetime.now() - timedelta(hours=50)
    db_session.commit()

    # Now it should be cleaned up safely
    deleted = cleanup_orphaned_attachments(db_session, older_than_hours=48)
    assert deleted == 1
    assert db_session.query(Attachment).filter(Attachment.id == att_id).first() is None
