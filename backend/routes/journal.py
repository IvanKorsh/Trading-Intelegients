from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from typing import Optional
from datetime import date

from backend.database import get_db
from backend.schemas.trade import (
    TradingIdeaCreate, TradingIdeaUpdate, TradingIdeaDetailResponse,
    ExecutionQuickCloseRequest
)
from backend.schemas.journal import JournalListResponse
from backend.services.journal_service import (
    create_trade_idea, get_trade_idea_detail,
    update_trade_idea, delete_trade_idea, list_journal,
    quick_close_execution
)

router = APIRouter(prefix="/journal", tags=["Journal"])

@router.get("", response_model=JournalListResponse)
def get_journal(
    instrument: Optional[str] = Query(None),
    account_id: Optional[int] = Query(None),
    direction: Optional[str] = Query(None),
    result: Optional[str] = Query(None),
    start_date: Optional[date] = Query(None),
    end_date: Optional[date] = Query(None),
    strategy_id: Optional[int] = Query(None),
    is_playbook_example: Optional[bool] = Query(None),
    playbook_type: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    sort_order: Optional[str] = Query("desc", pattern="^(asc|desc|newest|oldest)$"),
    db: Session = Depends(get_db)
):
    return list_journal(
        db=db,
        instrument=instrument,
        account_id=account_id,
        direction=direction,
        result=result,
        start_date=start_date,
        end_date=end_date,
        strategy_id=strategy_id,
        is_playbook_example=is_playbook_example,
        playbook_type=playbook_type,
        sort_order=sort_order or "desc",
        limit=limit,
        offset=offset
    )

@router.post("/ideas", response_model=TradingIdeaDetailResponse, status_code=status.HTTP_201_CREATED)
def create_idea(data: TradingIdeaCreate, db: Session = Depends(get_db)):
    return create_trade_idea(db, data)

@router.get("/ideas/{idea_id}", response_model=TradingIdeaDetailResponse)
def get_idea(idea_id: int, db: Session = Depends(get_db)):
    idea = get_trade_idea_detail(db, idea_id)
    if not idea:
        raise HTTPException(status_code=404, detail="Trade idea not found")
    return idea

@router.put("/ideas/{idea_id}", response_model=TradingIdeaDetailResponse)
def update_idea(idea_id: int, data: TradingIdeaUpdate, db: Session = Depends(get_db)):
    updated = update_trade_idea(db, idea_id, data)
    if not updated:
        raise HTTPException(status_code=404, detail="Trade idea not found")
    return updated

@router.delete("/ideas/{idea_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_idea(idea_id: int, db: Session = Depends(get_db)):
    success = delete_trade_idea(db, idea_id)
    if not success:
        raise HTTPException(status_code=404, detail="Trade idea not found")
    return None

@router.post("/executions/{execution_id}/quick-close", response_model=TradingIdeaDetailResponse)
def quick_close(
    execution_id: int,
    data: ExecutionQuickCloseRequest,
    db: Session = Depends(get_db)
):
    return quick_close_execution(db, execution_id, data)
