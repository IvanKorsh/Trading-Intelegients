from pydantic import BaseModel, Field, ConfigDict, field_validator
from typing import Optional, List, Literal
from datetime import date, datetime

DirectionType = Literal["Long", "Short"]
ResultType = Literal["Win", "Lose", "BE", "Missed", "Open", "Unspecified"]
SectionType = Literal["analysis", "review"]
IdeaStatusType = Literal["open", "closed", "missed", "cancelled"]
PlaybookType = Literal["reference_setup", "learning_mistake", "special_case"]

class ExecutionCreate(BaseModel):
    id: Optional[int] = None
    account_id: int
    direction: DirectionType
    entry_date: date
    entry_time: Optional[str] = None
    exit_date: Optional[date] = None
    exit_time: Optional[str] = None
    exit_date_source: Optional[str] = None
    timezone: str = "Europe/Kyiv"
    entry_time_source: str = "manual"  # auto, confirmed, manual, legacy_unverified
    actual_risk_pct: float = Field(..., ge=0.01, le=100.0)
    target_pct: Optional[float] = Field(None, ge=0.0)
    realized_r: Optional[float] = None
    planned_rr: Optional[float] = None
    calculated_pnl_pct: Optional[float] = None
    pnl_amount: Optional[float] = None
    result: ResultType = "Unspecified"
    discipline_entry: str = "unrated"  # followed, deviated, unrated
    discipline_management: str = "unrated"
    discipline_exit: str = "unrated"
    management_tags: List[str] = Field(default_factory=list)
    management_reason: Optional[str] = None
    management_comment: Optional[str] = None
    exit_reason: Optional[str] = None
    exit_attachment_id: Optional[int] = None
    entry_price: Optional[float] = None
    sl_price: Optional[float] = None
    tp_price: Optional[float] = None
    post_exit_audit_json: Optional[str] = None

    @field_validator("result", mode="after")
    @classmethod
    def validate_or_reconcile_result(cls, v: str) -> str:
        return v

    def model_post_init(self, __context) -> None:
        # Enforce canonical consistency if financial metric is present
        effective_r = self.realized_r
        if effective_r is None and self.calculated_pnl_pct is not None and self.actual_risk_pct > 0:
            effective_r = round(self.calculated_pnl_pct / self.actual_risk_pct, 4)

        if effective_r is not None:
            # If numeric result is present, canonical classification must govern
            # Win (> 0.001R), Lose (< -0.001R), BE (abs <= 0.001R)
            if effective_r > 0.001:
                self.result = "Win"
            elif effective_r < -0.001:
                self.result = "Lose"
            else:
                self.result = "BE"

class ExecutionResponse(BaseModel):
    id: int
    idea_id: int
    account_id: int
    account_name: Optional[str] = None
    direction: DirectionType
    entry_date: date
    entry_time: Optional[str] = None
    exit_date: Optional[date] = None
    exit_time: Optional[str] = None
    exit_date_source: Optional[str] = None
    timezone: str
    trading_session: Optional[str] = None
    entry_time_source: str = "legacy_unverified"
    actual_risk_pct: float
    target_pct: Optional[float] = None
    realized_r: Optional[float] = None
    planned_rr: Optional[float] = None
    calculated_pnl_pct: Optional[float] = None
    pnl_amount: Optional[float] = None
    result: ResultType
    discipline_entry: str = "unrated"
    discipline_management: str = "unrated"
    discipline_exit: str = "unrated"
    management_tags: List[str] = Field(default_factory=list)
    duration_minutes: Optional[int] = None
    management_reason: Optional[str] = None
    management_comment: Optional[str] = None
    exit_reason: Optional[str] = None
    exit_attachment_id: Optional[int] = None
    entry_price: Optional[float] = None
    sl_price: Optional[float] = None
    tp_price: Optional[float] = None
    post_exit_audit_json: Optional[str] = None
    exit_attachment: Optional[BlockAttachmentItem] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)

class BlockAttachmentItem(BaseModel):
    attachment_id: int
    order_index: int
    url: str
    original_filename: str
    file_size: int

class DescriptionBlockCreate(BaseModel):
    id: Optional[int] = None
    section: SectionType
    timeframe: Optional[str] = None
    asset: Optional[str] = None
    order_index: int = 0
    content: str = ""
    attachment_ids: List[int] = Field(default_factory=list)

class DescriptionBlockResponse(BaseModel):
    id: int
    idea_id: int
    section: SectionType
    timeframe: Optional[str] = None
    asset: Optional[str] = None
    order_index: int
    content: str
    attachments: List[BlockAttachmentItem] = Field(default_factory=list)
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

class TradingIdeaCreate(BaseModel):
    client_id: str = Field(..., min_length=1, max_length=100)
    draft_id: Optional[str] = None
    instrument: str = Field(..., min_length=1, max_length=50)
    title: Optional[str] = None
    status: IdeaStatusType = "closed"
    strategy_id: Optional[int] = None
    strategy_version: Optional[str] = None
    is_playbook_example: bool = False
    playbook_type: Optional[PlaybookType] = None
    playbook_notes: Optional[str] = None
    post_exit_note: Optional[str] = None
    factor_ids: List[int] = Field(default_factory=list)
    executions: List[ExecutionCreate] = Field(default_factory=list)
    blocks: List[DescriptionBlockCreate] = Field(default_factory=list)

class TradingIdeaUpdate(BaseModel):
    instrument: Optional[str] = None
    title: Optional[str] = None
    status: Optional[IdeaStatusType] = None
    strategy_id: Optional[int] = None
    strategy_version: Optional[str] = None
    is_playbook_example: Optional[bool] = None
    playbook_type: Optional[PlaybookType] = None
    playbook_notes: Optional[str] = None
    post_exit_note: Optional[str] = None
    factor_ids: Optional[List[int]] = None
    executions: Optional[List[ExecutionCreate]] = None
    blocks: Optional[List[DescriptionBlockCreate]] = None

class SetupFactorBrief(BaseModel):
    id: int
    name: str
    category: str

    model_config = ConfigDict(from_attributes=True)

class TradingIdeaDetailResponse(BaseModel):
    id: int
    client_id: str
    instrument: str
    instrument_category: str
    title: Optional[str] = None
    status: str
    strategy_id: Optional[int] = None
    strategy_name: Optional[str] = None
    strategy_version: Optional[str] = None
    is_playbook_example: bool = False
    playbook_type: Optional[str] = None
    playbook_notes: Optional[str] = None
    post_exit_note: Optional[str] = None
    factors: List[SetupFactorBrief] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime
    executions: List[ExecutionResponse]
    blocks: List[DescriptionBlockResponse]

    model_config = ConfigDict(from_attributes=True)

class QuickCloseReviewBlock(BaseModel):
    id: Optional[int] = None
    section: SectionType = "review"
    timeframe: Optional[str] = None
    order_index: int = 0
    content: str = ""
    attachment_ids: List[int] = Field(default_factory=list)

class ExecutionQuickCloseRequest(BaseModel):
    exit_date: date
    exit_time: Optional[str] = None
    exit_date_source: Optional[str] = None
    realized_r: Optional[float] = None
    calculated_pnl_pct: Optional[float] = None
    pnl_amount: Optional[float] = None
    result: ResultType = "Win"
    discipline_entry: Optional[str] = "unrated"
    discipline_management: Optional[str] = "unrated"
    discipline_exit: Optional[str] = "unrated"
    management_tags: List[str] = Field(default_factory=list)
    management_reason: Optional[str] = None
    management_comment: Optional[str] = None
    exit_reason: Optional[str] = None
    exit_attachment_id: Optional[int] = None
    entry_price: Optional[float] = None
    sl_price: Optional[float] = None
    tp_price: Optional[float] = None
    post_exit_audit_json: Optional[str] = None
    review_blocks: List[QuickCloseReviewBlock] = Field(default_factory=list)

    def model_post_init(self, __context) -> None:
        if self.realized_r is not None:
            if self.realized_r > 0.3:
                self.result = "Win"
            elif self.realized_r < -0.3:
                self.result = "Lose"
            else:
                self.result = "BE"
