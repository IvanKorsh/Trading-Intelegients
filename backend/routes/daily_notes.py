from datetime import date, datetime
from typing import Optional
from fastapi import APIRouter, Depends, Query, Path, HTTPException, status
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.schemas.daily_note import (
    DailyNoteResponse,
    DailyNoteListResponse,
    DailyNoteCreateOrUpdate,
)
from backend.services.daily_note_service import (
    get_daily_notes,
    get_daily_note_by_date,
    upsert_daily_note,
    delete_daily_note,
)

router = APIRouter(prefix="/daily-notes", tags=["daily-notes"])


def parse_date_str(date_str: str) -> date:
    try:
        return datetime.strptime(date_str.strip(), "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid date format '{date_str}'. Expected YYYY-MM-DD."
        )


@router.get("", response_model=DailyNoteListResponse)
def list_notes(
    month: Optional[str] = Query(None, description="Month filter (YYYY-MM)"),
    from_date: Optional[date] = Query(None, alias="from", description="From date (YYYY-MM-DD)"),
    to_date: Optional[date] = Query(None, alias="to", description="To date (YYYY-MM-DD)"),
    search: Optional[str] = Query(None, description="Search text in notes"),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db)
):
    items, total = get_daily_notes(
        db,
        month=month,
        from_date=from_date,
        to_date=to_date,
        search=search,
        limit=limit,
        offset=offset
    )
    return DailyNoteListResponse(items=items, total=total)


@router.get("/{date_str}", response_model=DailyNoteResponse)
def get_note(
    date_str: str = Path(..., description="Date in YYYY-MM-DD format"),
    db: Session = Depends(get_db)
):
    target_date = parse_date_str(date_str)
    note = get_daily_note_by_date(db, target_date)
    if not note:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Daily note for {date_str} not found."
        )
    return note


@router.put("/{date_str}", response_model=DailyNoteResponse)
def save_note(
    payload: DailyNoteCreateOrUpdate,
    date_str: str = Path(..., description="Date in YYYY-MM-DD format"),
    db: Session = Depends(get_db)
):
    target_date = parse_date_str(date_str)
    return upsert_daily_note(db, target_date, payload.content)


@router.delete("/{date_str}")
def remove_note(
    date_str: str = Path(..., description="Date in YYYY-MM-DD format"),
    db: Session = Depends(get_db)
):
    target_date = parse_date_str(date_str)
    success = delete_daily_note(db, target_date)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Daily note for {date_str} not found."
        )
    return {"status": "deleted", "note_date": date_str}
