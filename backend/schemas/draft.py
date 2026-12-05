from pydantic import BaseModel, Field, ConfigDict
from typing import Any, List, Optional
from datetime import datetime

class DraftCreate(BaseModel):
    draft_id: str = Field(..., min_length=1, max_length=100)
    payload: Any  # Arbitrary JSON object representing editor form
    attachment_ids: List[int] = Field(default_factory=list)

class DraftResponse(BaseModel):
    draft_id: str
    payload: Any
    attachment_ids: List[int]
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)
