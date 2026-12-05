from fastapi import APIRouter, Depends, UploadFile, File, Form, HTTPException, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from typing import Optional

from backend.database import get_db
from backend.models.trade import Attachment
from backend.schemas.attachment import UploadResponse
from backend.services.media_service import save_attachment_file, get_attachment_path, cleanup_orphaned_attachments

router = APIRouter(prefix="/attachments", tags=["Attachments"])

MAX_ATTACHMENT_SIZE_BYTES = 15 * 1024 * 1024  # 15 MB limit
ALLOWED_UPLOAD_CONTENT_TYPES = {"image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"}

@router.post("/upload", response_model=UploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_attachment(
    file: UploadFile = File(...),
    draft_id: Optional[str] = Form(None),
    db: Session = Depends(get_db)
):
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    if len(content) > MAX_ATTACHMENT_SIZE_BYTES:
        raise HTTPException(
            status_code=400,
            detail=f"File size ({len(content)} bytes) exceeds the maximum limit of {MAX_ATTACHMENT_SIZE_BYTES // (1024*1024)}MB"
        )

    content_type = (file.content_type or "image/png").lower()
    if content_type not in ALLOWED_UPLOAD_CONTENT_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{content_type}'. Allowed: {', '.join(sorted(ALLOWED_UPLOAD_CONTENT_TYPES))}"
        )

    try:
        att, is_new = save_attachment_file(
            db=db,
            file_bytes=content,
            original_filename=file.filename or "upload.png",
            mime_type=content_type,
            draft_id=draft_id
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    return UploadResponse(
        id=att.id,
        url=f"/api/v1/attachments/{att.id}",
        file_hash=att.file_hash,
        original_filename=att.original_filename,
        mime_type=att.mime_type,
        file_size=att.file_size,
        is_new=is_new
    )

@router.get("/{attachment_id}")
def get_attachment(attachment_id: int, db: Session = Depends(get_db)):
    att = db.query(Attachment).filter(Attachment.id == attachment_id).first()
    if not att:
        raise HTTPException(status_code=404, detail="Attachment not found")
    
    file_path = get_attachment_path(att)
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Attachment file not found on disk")
        
    return FileResponse(path=file_path, media_type=att.mime_type, filename=att.original_filename)

@router.post("/cleanup")
def run_orphan_cleanup(older_than_hours: int = 48, db: Session = Depends(get_db)):
    deleted_count = cleanup_orphaned_attachments(db, older_than_hours=older_than_hours)
    return {"deleted_attachments": deleted_count}
