from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.schemas.draft import DraftCreate, DraftResponse
from backend.services.draft_service import save_draft, get_draft, delete_draft

router = APIRouter(prefix="/journal/drafts", tags=["Drafts"])

@router.post("", response_model=DraftResponse)
def persist_draft(data: DraftCreate, db: Session = Depends(get_db)):
    return save_draft(db, data)

@router.get("/{draft_id}", response_model=DraftResponse)
def fetch_draft(draft_id: str, db: Session = Depends(get_db)):
    draft = get_draft(db, draft_id)
    if not draft:
        raise HTTPException(status_code=404, detail="Draft not found")
    return draft

@router.delete("/{draft_id}", status_code=status.HTTP_204_NO_CONTENT)
def discard_draft(draft_id: str, db: Session = Depends(get_db)):
    deleted = delete_draft(db, draft_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Draft not found")
    return None
