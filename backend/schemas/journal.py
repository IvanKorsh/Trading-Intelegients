from pydantic import BaseModel
from typing import Optional, List
from datetime import date, datetime


class JournalFactorBrief(BaseModel):
    id: int
    name: str
    category: Optional[str] = None


class JournalExecutionItem(BaseModel):
    id: int
    account_id: int
    account_name: str
    direction: str
    entry_date: date
    entry_time: Optional[str] = None
    exit_date: Optional[date] = None
    exit_time: Optional[str] = None
    exit_date_source: Optional[str] = None
    trading_session: Optional[str] = None
    actual_risk_pct: float
    planned_rr: Optional[float] = None
    target_pct: Optional[float] = None
    realized_r: Optional[float] = None
    calculated_pnl_pct: Optional[float] = None
    pnl_amount: Optional[float] = None
    result: str
    exit_reason: Optional[str] = None
    management_comment: Optional[str] = None
    entry_price: Optional[float] = None
    sl_price: Optional[float] = None
    tp_price: Optional[float] = None
    post_exit_audit_json: Optional[str] = None
    discipline_entry: Optional[str] = None
    discipline_management: Optional[str] = None
    discipline_exit: Optional[str] = None
    is_inconsistent: bool = False


class JournalListItem(BaseModel):
    idea_id: int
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
    created_at: datetime
    executions_count: int
    attachments_count: int
    factors: List[JournalFactorBrief] = []

    # Primary execution summary (or first execution) for backward compatibility
    execution_id: Optional[int] = None
    account_id: int
    account_name: str
    direction: str
    entry_date: date
    entry_time: Optional[str] = None
    trading_session: Optional[str] = None
    actual_risk_pct: float
    planned_rr: Optional[float] = None
    realized_r: Optional[float] = None
    calculated_pnl_pct: Optional[float] = None
    result: str
    exit_reason: Optional[str] = None
    executions: List[JournalExecutionItem] = []


class JournalSummary(BaseModel):
    total_ideas: int
    closed_count: int
    open_count: int
    missed_count: int
    wins_count: int
    losses_count: int
    be_count: int
    winrate: Optional[float] = None
    expectancy: Optional[float] = None
    net_r: float
    null_r_count: int


class JournalListResponse(BaseModel):
    items: List[JournalListItem]
    total_count: int
    limit: int
    offset: int
    summary: Optional[JournalSummary] = None
