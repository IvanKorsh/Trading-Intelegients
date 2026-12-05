from pydantic import BaseModel, Field, ConfigDict
from typing import Optional, List
from datetime import datetime

class InstrumentCreate(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=30)
    category: Optional[str] = None
    display_name: Optional[str] = None
    is_favorite: bool = False
    is_active: bool = True
    description: Optional[str] = None

class InstrumentUpdate(BaseModel):
    category: Optional[str] = None
    display_name: Optional[str] = None
    is_favorite: Optional[bool] = None
    is_active: Optional[bool] = None
    description: Optional[str] = None

class InstrumentResponse(BaseModel):
    id: int
    symbol: str
    category: str
    display_name: Optional[str] = None
    is_favorite: bool
    is_active: bool
    description: Optional[str] = None
    last_used_at: datetime

    model_config = ConfigDict(from_attributes=True)

class InstrumentUsageResponse(BaseModel):
    instrument_id: int
    symbol: str
    usage_count: int
    can_delete: bool

class StrategyCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = ""
    target_markets: Optional[str] = ""
    target_sessions: Optional[str] = ""
    timeframes: Optional[str] = ""
    rules_notes: Optional[str] = ""
    is_active: bool = True

class StrategyUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    target_markets: Optional[str] = None
    target_sessions: Optional[str] = None
    timeframes: Optional[str] = None
    rules_notes: Optional[str] = None
    is_active: Optional[bool] = None

class StrategyResponse(BaseModel):
    id: int
    name: str
    description: Optional[str] = None
    target_markets: Optional[str] = None
    target_sessions: Optional[str] = None
    timeframes: Optional[str] = None
    rules_notes: Optional[str] = None
    is_active: bool
    created_at: datetime
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)

class SetupFactorCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    category: str = "General"
    is_active: bool = True

class SetupFactorUpdate(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    is_active: Optional[bool] = None

class SetupFactorResponse(BaseModel):
    id: int
    name: str
    category: str
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
