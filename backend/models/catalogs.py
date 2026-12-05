from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey, Table
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship

from backend.database import Base

# Association table for TradingIdea <-> SetupFactor (M:N)
idea_factors = Table(
    "idea_factors",
    Base.metadata,
    Column("idea_id", Integer, ForeignKey("trading_ideas.id", ondelete="CASCADE"), primary_key=True),
    Column("factor_id", Integer, ForeignKey("setup_factors.id", ondelete="CASCADE"), primary_key=True)
)

class Instrument(Base):
    __tablename__ = "instruments"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    symbol = Column(String, unique=True, index=True, nullable=False)
    display_name = Column(String, nullable=True)
    category = Column(String, nullable=False)  # Forex, Crypto, Indices, Commodities
    is_favorite = Column(Boolean, nullable=False, default=False)
    is_active = Column(Boolean, nullable=False, default=True)
    description = Column(String, nullable=True)
    last_used_at = Column(DateTime, server_default=func.now(), onupdate=func.now(), nullable=False)

class Strategy(Base):
    __tablename__ = "strategies"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    name = Column(String, unique=True, index=True, nullable=False)
    description = Column(String, nullable=True, default="")
    target_markets = Column(String, nullable=True, default="")
    target_sessions = Column(String, nullable=True, default="")
    timeframes = Column(String, nullable=True, default="")
    rules_notes = Column(String, nullable=True, default="")
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now(), nullable=False)

    trading_ideas = relationship("TradingIdea", back_populates="strategy")

class SetupFactor(Base):
    __tablename__ = "setup_factors"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    name = Column(String, unique=True, index=True, nullable=False)
    category = Column(String, nullable=False, default="General")  # Liquidity, Structure, Imbalance
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, server_default=func.now(), nullable=False)

    trading_ideas = relationship("TradingIdea", secondary=idea_factors, back_populates="factors")
