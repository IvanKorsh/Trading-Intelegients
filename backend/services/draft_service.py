import json
from typing import Optional
from sqlalchemy.orm import Session

from backend.models.draft import Draft, DraftAttachment
from backend.models.trade import Attachment
from backend.schemas.draft import DraftCreate, DraftResponse

def save_draft(db: Session, data: DraftCreate) -> DraftResponse:
    payload_str = json.dumps(data.payload, default=str)
    
    draft = db.query(Draft).filter(Draft.draft_id == data.draft_id).first()
    if draft:
        draft.payload_json = payload_str
    else:
        draft = Draft(draft_id=data.draft_id, payload_json=payload_str)
        db.add(draft)
    
    # Synchronize attachments with draft
    db.query(DraftAttachment).filter(DraftAttachment.draft_id == data.draft_id).delete()
    for att_id in data.attachment_ids:
        # Check if attachment exists
        att_exists = db.query(Attachment.id).filter(Attachment.id == att_id).first()
        if att_exists:
            db.add(DraftAttachment(draft_id=data.draft_id, attachment_id=att_id))
            
    db.commit()
    db.refresh(draft)

    return DraftResponse(
        draft_id=draft.draft_id,
        payload=json.loads(draft.payload_json),
        attachment_ids=data.attachment_ids,
        created_at=draft.created_at,
        updated_at=draft.updated_at
    )

def get_draft(db: Session, draft_id: str) -> Optional[DraftResponse]:
    draft = db.query(Draft).filter(Draft.draft_id == draft_id).first()
    if not draft:
        return None
    
    links = db.query(DraftAttachment.attachment_id).filter(DraftAttachment.draft_id == draft_id).all()
    att_ids = [row[0] for row in links]
    
    return DraftResponse(
        draft_id=draft.draft_id,
        payload=json.loads(draft.payload_json),
        attachment_ids=att_ids,
        created_at=draft.created_at,
        updated_at=draft.updated_at
    )

def delete_draft(db: Session, draft_id: str) -> bool:
    draft = db.query(Draft).filter(Draft.draft_id == draft_id).first()
    if not draft:
        return False
    db.delete(draft)
    db.commit()
    return True
