from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship

from backend.database import Base

class Account(Base):
    __tablename__ = "accounts"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    name = Column(String, nullable=False)
    provider = Column(String, nullable=False)  # FTMO, FundingPips, Personal, etc.
    account_type = Column(String, nullable=False)  # Prop Challenge, Prop Funded, Personal Live, Demo
    initial_balance = Column(Float, nullable=True)
    currency = Column(String, nullable=False, default="USD")
    default_risk_pct = Column(Float, nullable=False, default=1.0)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now(), nullable=False)

    executions = relationship("Execution", back_populates="account", cascade="all, delete-orphan")
    challenge_profile = relationship("AccountChallengeProfile", back_populates="account", uselist=False, cascade="all, delete-orphan")
