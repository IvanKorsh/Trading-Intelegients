from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.orm import Session
from typing import Optional, List

from backend.database import get_db
from backend.schemas.delayed_review import (
    DelayedReviewQueueMetrics,
    DelayedReviewCandidate,
    DelayedReviewCreate,
    DelayedReviewResponse,
    DelayedReviewHistoryItem,
    DelayedReviewDetailResponse,
)
from backend.services import delayed_review_service

router = APIRouter(prefix="/delayed-review", tags=["Delayed Review"])

@router.get("/queue-metrics", response_model=DelayedReviewQueueMetrics)
def get_queue_metrics(db: Session = Depends(get_db)):
    return delayed_review_service.get_queue_metrics(db)

@router.get("/random", response_model=Optional[DelayedReviewCandidate])
def get_random_candidate(
    exclude_ids: Optional[str] = Query(None, description="Comma-separated list of execution IDs to skip"),
    db: Session = Depends(get_db)
):
    parsed_ids = []
    if exclude_ids:
        try:
            parsed_ids = [int(i.strip()) for i in exclude_ids.split(",") if i.strip()]
        except ValueError:
            parsed_ids = []
    return delayed_review_service.get_random_candidate(db, exclude_ids=parsed_ids)

@router.get("/candidate/{execution_id}", response_model=DelayedReviewCandidate)
def get_candidate(execution_id: int, db: Session = Depends(get_db)):
    return delayed_review_service.get_candidate_by_id(db, execution_id)

@router.post("", response_model=DelayedReviewResponse)
def submit_delayed_review(
    data: DelayedReviewCreate,
    db: Session = Depends(get_db)
):
    return delayed_review_service.submit_delayed_review(db, data)

@router.get("/history", response_model=List[DelayedReviewHistoryItem])
def list_history(db: Session = Depends(get_db)):
    return delayed_review_service.list_history(db)

@router.get("/{review_id}", response_model=DelayedReviewDetailResponse)
def get_review_detail(review_id: int, db: Session = Depends(get_db)):
    return delayed_review_service.get_review_detail(db, review_id)
