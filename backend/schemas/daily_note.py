from datetime import date, datetime
from typing import Optional, List
from pydantic import BaseModel, Field, ConfigDict

class DailyNoteDayStats(BaseModel):
    net_r: float = 0.0
    trades_count: int = 0
    wins: int = 0
    losses: int = 0
    be: int = 0
    scope: str = "Native executions • All Accounts"

class DailyNoteCreateOrUpdate(BaseModel):
    content: str = Field(..., max_length=20000, description="Note markdown/text content")

class DailyNoteResponse(BaseModel):
    id: int
    note_date: date
    content: str
    created_at: datetime
    updated_at: datetime
    day_stats: Optional[DailyNoteDayStats] = None

    model_config = ConfigDict(from_attributes=True)

class DailyNoteListResponse(BaseModel):
    items: List[DailyNoteResponse]
    total: int
