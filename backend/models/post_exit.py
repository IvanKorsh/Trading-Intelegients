from sqlalchemy import Column, Integer, String, Float, Boolean, Text, DateTime, ForeignKey
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship
from backend.database import Base


class PostExitReview(Base):
    __tablename__ = "post_exit_reviews"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    execution_id = Column(Integer, ForeignKey("executions.id", ondelete="CASCADE"), unique=True, index=True, nullable=False)
    symbol = Column(String(30), nullable=False, default="BTCUSDT")
    direction = Column(String(10), nullable=False)  # Long, Short
    entry_price = Column(Float, nullable=True)
    initial_sl = Column(Float, nullable=True)
    planned_tp = Column(Float, nullable=True)
    actual_exit_price = Column(Float, nullable=True)
    exit_time_utc = Column(DateTime, nullable=True)
    window_end_utc = Column(DateTime, nullable=True)
    provider = Column(String(50), nullable=False, default="binance_spot")
    provider_symbol = Column(String(50), nullable=False, default="BTCUSDT")
    timeframe = Column(String(10), nullable=False, default="1m")
    
    # Status: 'ready', 'pending', 'insufficient_data', 'market_data_unavailable', 'incomplete_data', 'needs_review'
    status = Column(String(30), nullable=False, default="pending")
    status_reason = Column(String(255), nullable=True)

    # Calculated 4h metrics
    # 1. Entry-anchored theoretical metrics
    best_r_from_entry = Column(Float, nullable=True)
    worst_r_from_entry = Column(Float, nullable=True)
    r_at_4h_from_entry = Column(Float, nullable=True)
    r_at_4h_timestamp_utc = Column(DateTime, nullable=True)

    # 2. Movement relative to actual exit price (if exit price provided)
    post_exit_mfe_r = Column(Float, nullable=True)
    post_exit_mae_r = Column(Float, nullable=True)
    post_exit_change_at_4h_r = Column(Float, nullable=True)
    r_after_4h = Column(Float, nullable=True)  # Legacy alias for r_at_4h_from_entry

    # Window coverage bounds
    coverage_candles_count = Column(Integer, nullable=True)
    coverage_start_utc = Column(DateTime, nullable=True)
    coverage_end_utc = Column(DateTime, nullable=True)

    tp_reached = Column(Boolean, nullable=True)
    sl_reached = Column(Boolean, nullable=True)
    return_to_entry = Column(Boolean, nullable=True)
    
    tp_reached_time_utc = Column(DateTime, nullable=True)
    sl_reached_time_utc = Column(DateTime, nullable=True)
    return_to_entry_time_utc = Column(DateTime, nullable=True)
    order_ambiguous = Column(Boolean, nullable=False, default=False)

    # Serialized candle data for charting (JSON array of {time, open, high, low, close, volume})
    candles_json = Column(Text, nullable=True)

    # Deterministic narrative summaries
    summary_uk = Column(Text, nullable=True)
    summary_en = Column(Text, nullable=True)

    calculation_version = Column(Integer, nullable=False, default=1)
    last_analyzed_at = Column(DateTime, server_default=func.now(), onupdate=func.now(), nullable=False)
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now(), nullable=False)

    execution = relationship("Execution", backref="post_exit_review")
