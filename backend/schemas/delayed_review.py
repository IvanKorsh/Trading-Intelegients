from pydantic import BaseModel, Field, ConfigDict
from typing import Optional, List
from datetime import date, datetime
from backend.schemas.trade import SetupFactorBrief, DescriptionBlockResponse, ExecutionResponse

class DelayedReviewQueueMetrics(BaseModel):
    available_count: int
    upcoming_count: int
    unresolved_count: int
    completed_count: int

class DelayedReviewCandidate(BaseModel):
    execution_id: int
    idea_id: int
    instrument: str
    instrument_category: str
    title: Optional[str] = None
    direction: str
    entry_date: date
    entry_time: Optional[str] = None
    exit_date: Optional[date] = None
    exit_time: Optional[str] = None
    timezone: str
    trading_session: Optional[str] = None
    actual_risk_pct: float
    planned_rr: Optional[float] = None
    realized_r: Optional[float] = None
    calculated_pnl_pct: Optional[float] = None
    pnl_amount: Optional[float] = None
    result: str
    exit_reason: Optional[str] = None
    management_reason: Optional[str] = None
    management_comment: Optional[str] = None
    strategy_id: Optional[int] = None
    strategy_name: Optional[str] = None
    strategy_version: Optional[str] = None
    factors: List[SetupFactorBrief] = Field(default_factory=list)
    blocks: List[DescriptionBlockResponse] = Field(default_factory=list)
    hours_since_exit: float
    eligible_at: datetime

    model_config = ConfigDict(from_attributes=True)

class DelayedReviewCreate(BaseModel):
    execution_id: int
    blind_mode_used: bool = False
    entry_rating: Optional[int] = Field(None, ge=1, le=5)
    discipline_rating: Optional[int] = Field(None, ge=1, le=5)
    management_rating: Optional[int] = Field(None, ge=1, le=5)
    psychology_rating: Optional[int] = Field(None, ge=1, le=5)
    exit_rating: Optional[int] = Field(None, ge=1, le=5)
    answers: Optional[str] = None
    key_takeaway: Optional[str] = None
    action_items: Optional[str] = None
    form_version: int = 1

class DelayedReviewResponse(BaseModel):
    id: int
    execution_id: int
    status: str
    blind_mode_used: bool
    entry_rating: Optional[int] = None
    discipline_rating: Optional[int] = None
    management_rating: Optional[int] = None
    psychology_rating: Optional[int] = None
    exit_rating: Optional[int] = None
    answers: Optional[str] = None
    key_takeaway: Optional[str] = None
    action_items: Optional[str] = None
    form_version: int
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)

class DelayedReviewHistoryItem(BaseModel):
    id: int
    execution_id: int
    idea_id: int
    instrument: str
    direction: str
    exit_date: Optional[date] = None
    result: str
    realized_r: Optional[float] = None
    blind_mode_used: bool
    entry_rating: Optional[int] = None
    discipline_rating: Optional[int] = None
    management_rating: Optional[int] = None
    psychology_rating: Optional[int] = None
    exit_rating: Optional[int] = None
    key_takeaway: Optional[str] = None
    reviewed_at: datetime

    model_config = ConfigDict(from_attributes=True)

class DelayedReviewDetailResponse(BaseModel):
    review: DelayedReviewResponse
    execution: ExecutionResponse
    idea_id: int
    instrument: str
    title: Optional[str] = None
    strategy_name: Optional[str] = None
    factors: List[SetupFactorBrief] = Field(default_factory=list)
    blocks: List[DescriptionBlockResponse] = Field(default_factory=list)
