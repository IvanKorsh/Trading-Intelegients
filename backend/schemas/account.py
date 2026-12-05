from pydantic import BaseModel, Field, ConfigDict
from typing import Optional
from datetime import datetime

class AccountBase(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    provider: str = Field(..., min_length=1, max_length=100)
    account_type: str = Field(..., min_length=1, max_length=50)
    initial_balance: Optional[float] = None
    currency: str = Field(default="USD", max_length=10)
    default_risk_pct: float = Field(default=1.0, ge=0.01, le=100.0)
    is_active: bool = True

class AccountCreate(AccountBase):
    pass

class AccountUpdate(BaseModel):
    name: Optional[str] = None
    provider: Optional[str] = None
    account_type: Optional[str] = None
    initial_balance: Optional[float] = None
    currency: Optional[str] = None
    default_risk_pct: Optional[float] = None
    is_active: Optional[bool] = None

class AccountResponse(AccountBase):
    id: int
    created_at: datetime
    updated_at: datetime
    executions_count: Optional[int] = 0

    model_config = ConfigDict(from_attributes=True)
