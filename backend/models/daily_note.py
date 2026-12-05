from sqlalchemy import Column, Integer, Text, Date, DateTime
from sqlalchemy.sql import func
from backend.database import Base

class DailyTradingNote(Base):
    __tablename__ = "daily_trading_notes"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    note_date = Column(Date, unique=True, index=True, nullable=False)
    content = Column(Text, nullable=False, default="")
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now(), nullable=False)
