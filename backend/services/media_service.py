import hashlib
from pathlib import Path
from datetime import datetime, timedelta
from typing import Optional, Tuple
from sqlalchemy.orm import Session
from fastapi import UploadFile

from backend.config import settings
from backend.models.trade import Attachment, BlockAttachment
from backend.models.draft import DraftAttachment

ALLOWED_MIME_TYPES = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/webp": ".webp",
    "image/gif": ".gif"
}

def save_attachment_file(
    db: Session,
    file_bytes: bytes,
    original_filename: str,
    mime_type: str,
    draft_id: Optional[str] = None
) -> Tuple[Attachment, bool]:
    """
    Saves file to disk with SHA-256 hash deduplication.
    Returns (Attachment, is_new: bool).
    """
    file_hash = hashlib.sha256(file_bytes).hexdigest()
    file_size = len(file_bytes)
    
    # 1. Check if attachment already exists in DB
    existing_attachment = db.query(Attachment).filter(Attachment.file_hash == file_hash).first()
    
    if existing_attachment:
        # If draft_id is provided, associate this attachment with the draft if not already associated
        if draft_id:
            _link_draft_attachment(db, draft_id, existing_attachment.id)
        return existing_attachment, False

    # 2. Validate and determine file extension
    norm_mime = (mime_type or "image/png").lower()
    if norm_mime not in ALLOWED_MIME_TYPES:
        raise ValueError(f"Unsupported media type: {mime_type}. Allowed types: {', '.join(ALLOWED_MIME_TYPES.keys())}")
    ext = ALLOWED_MIME_TYPES[norm_mime]
    now = datetime.now()
    rel_dir = Path("attachments") / now.strftime("%Y") / now.strftime("%m")
    abs_dir = settings.DATA_DIR / rel_dir
    abs_dir.mkdir(parents=True, exist_ok=True)
    
    target_filename = f"{file_hash}{ext}"
    rel_path = str(rel_dir / target_filename).replace("\\", "/")
    abs_path = abs_dir / target_filename

    # 3. Write file to disk
    if not abs_path.exists():
        with open(abs_path, "wb") as f:
            f.write(file_bytes)

    # 4. Insert DB record
    new_attachment = Attachment(
        file_hash=file_hash,
        original_filename=original_filename,
        relative_path=rel_path,
        mime_type=mime_type,
        file_size=file_size,
        created_at=now
    )
    db.add(new_attachment)
    db.commit()
    db.refresh(new_attachment)

    # 5. Link to draft if provided
    if draft_id:
        _link_draft_attachment(db, draft_id, new_attachment.id)

    return new_attachment, True

from backend.models.draft import Draft, DraftAttachment

def _link_draft_attachment(db: Session, draft_id: str, attachment_id: int):
    draft = db.query(Draft).filter(Draft.draft_id == draft_id).first()
    if not draft:
        draft = Draft(draft_id=draft_id, payload_json="{}")
        db.add(draft)
        db.flush()

    exists = db.query(DraftAttachment).filter(
        DraftAttachment.draft_id == draft_id,
        DraftAttachment.attachment_id == attachment_id
    ).first()
    if not exists:
        link = DraftAttachment(draft_id=draft_id, attachment_id=attachment_id)
        db.add(link)
    db.commit()

def get_attachment_path(attachment: Attachment) -> Path:
    return settings.DATA_DIR / Path(attachment.relative_path)

def cleanup_orphaned_attachments(db: Session, older_than_hours: int = 48) -> int:
    """
    Cleans up attachments that are not linked to any description_block or draft,
    and are older than older_than_hours.
    """
    threshold_time = datetime.now() - timedelta(hours=older_than_hours)
    
    # Query attachments with no block_attachments and no draft_attachments
    candidates = db.query(Attachment).filter(
        Attachment.created_at < threshold_time,
        ~Attachment.block_attachments.any(),
        ~Attachment.draft_attachments.any()
    ).all()

    deleted_count = 0
    for att in candidates:
        file_path = get_attachment_path(att)
        if file_path.exists():
            try:
                file_path.unlink()
            except Exception:
                pass
        db.delete(att)
        deleted_count += 1
    
    if deleted_count > 0:
        db.commit()
        
    return deleted_count
