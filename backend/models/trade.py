from sqlalchemy import Column, Integer, String, Float, Date, Time, DateTime, ForeignKey, Text, Boolean
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship

from backend.database import Base

class TradingIdea(Base):
    __tablename__ = "trading_ideas"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    client_id = Column(String, unique=True, index=True, nullable=False)
    instrument = Column(String, index=True, nullable=False)
    instrument_category = Column(String, index=True, nullable=False)
    title = Column(String, nullable=True)
    status = Column(String, nullable=False, default="closed")
    strategy_id = Column(Integer, ForeignKey("strategies.id", ondelete="SET NULL"), nullable=True, index=True)
    strategy_name_snapshot = Column(String(100), nullable=True)
    strategy_version = Column(String, nullable=True)
    is_playbook_example = Column(Boolean, nullable=False, default=False, server_default="0", index=True)
    playbook_type = Column(String(50), nullable=True)
    playbook_notes = Column(Text, nullable=True)
    post_exit_note = Column(Text, nullable=True)
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now(), nullable=False)

    strategy = relationship("Strategy", back_populates="trading_ideas")
    factors = relationship("SetupFactor", secondary="idea_factors", back_populates="trading_ideas")
    executions = relationship("Execution", back_populates="idea", cascade="all, delete-orphan")
    description_blocks = relationship(
        "DescriptionBlock",
        back_populates="idea",
        cascade="all, delete-orphan",
        order_by="DescriptionBlock.order_index"
    )

class Execution(Base):
    __tablename__ = "executions"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    idea_id = Column(Integer, ForeignKey("trading_ideas.id", ondelete="CASCADE"), nullable=False, index=True)
    account_id = Column(Integer, ForeignKey("accounts.id", ondelete="RESTRICT"), nullable=False, index=True)
    direction = Column(String, nullable=False)  # Long, Short
    entry_date = Column(Date, nullable=False, index=True)
    entry_time = Column(String, nullable=True)  # HH:MM:SS
    exit_date = Column(Date, nullable=True, index=True)
    exit_time = Column(String, nullable=True)   # HH:MM:SS
    exit_date_source = Column(String(50), nullable=True, default=None)  # inferred_import_same_day, confirmed, manual
    timezone = Column(String, nullable=False, default="Europe/Kyiv")
    trading_session = Column(String, nullable=True)  # London, New York AM, New York PM, Asia, Weekend / Crypto, Off-hours
    entry_time_source = Column(String, nullable=False, default="legacy_unverified")  # auto, confirmed, manual, legacy_unverified
    actual_risk_pct = Column(Float, nullable=False)
    target_pct = Column(Float, nullable=True)
    realized_r = Column(Float, nullable=True)
    planned_rr = Column(Float, nullable=True)
    calculated_pnl_pct = Column(Float, nullable=True)
    pnl_amount = Column(Float, nullable=True)
    result = Column(String, nullable=False, index=True)  # Win, Lose, BE, Missed, Open, Unspecified
    discipline_entry = Column(String, nullable=False, default="unrated")  # followed, deviated, unrated
    discipline_management = Column(String, nullable=False, default="unrated")
    discipline_exit = Column(String, nullable=False, default="unrated")
    management_tags = Column(Text, nullable=False, default="[]")  # JSON array of tags
    duration_minutes = Column(Integer, nullable=True)
    management_reason = Column(String, nullable=True)
    management_comment = Column(Text, nullable=True)
    exit_reason = Column(String, nullable=True)  # Stop Loss, Take Profit, Break-even Stop, Manual Exit, Other
    exit_attachment_id = Column(Integer, ForeignKey("attachments.id", ondelete="SET NULL"), nullable=True, index=True)
    entry_price = Column(Float, nullable=True)
    sl_price = Column(Float, nullable=True)
    tp_price = Column(Float, nullable=True)
    post_exit_audit_json = Column(Text, nullable=True)
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now(), nullable=False)

    idea = relationship("TradingIdea", back_populates="executions")
    account = relationship("Account", back_populates="executions")
    delayed_review = relationship("DelayedReview", back_populates="execution", uselist=False, cascade="all, delete-orphan")
    exit_attachment = relationship("Attachment", foreign_keys=[exit_attachment_id])

class DescriptionBlock(Base):
    __tablename__ = "description_blocks"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    idea_id = Column(Integer, ForeignKey("trading_ideas.id", ondelete="CASCADE"), nullable=False, index=True)
    section = Column(String, nullable=False)  # analysis, review
    timeframe = Column(String, nullable=True)  # e.g., '4H', '1H', '15M'
    asset = Column(String(50), nullable=True)  # e.g., 'EURUSD', 'NQ', 'BTCUSDT'
    order_index = Column(Integer, nullable=False, default=0)
    content = Column(Text, nullable=False, default="")
    created_at = Column(DateTime, server_default=func.now(), nullable=False)

    idea = relationship("TradingIdea", back_populates="description_blocks")
    block_attachments = relationship(
        "BlockAttachment",
        back_populates="block",
        cascade="all, delete-orphan",
        order_by="BlockAttachment.order_index"
    )

class Attachment(Base):
    __tablename__ = "attachments"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    file_hash = Column(String, unique=True, index=True, nullable=False)  # SHA-256
    original_filename = Column(String, nullable=False)
    relative_path = Column(String, nullable=False)
    mime_type = Column(String, nullable=False)
    file_size = Column(Integer, nullable=False)
    created_at = Column(DateTime, server_default=func.now(), nullable=False)

    block_attachments = relationship("BlockAttachment", back_populates="attachment")
    draft_attachments = relationship("DraftAttachment", back_populates="attachment")

class BlockAttachment(Base):
    __tablename__ = "block_attachments"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    block_id = Column(Integer, ForeignKey("description_blocks.id", ondelete="CASCADE"), nullable=False, index=True)
    attachment_id = Column(Integer, ForeignKey("attachments.id", ondelete="RESTRICT"), nullable=False, index=True)
    order_index = Column(Integer, nullable=False, default=0)

    block = relationship("DescriptionBlock", back_populates="block_attachments")
    attachment = relationship("Attachment", back_populates="block_attachments")

class DelayedReview(Base):
    __tablename__ = "delayed_reviews"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    execution_id = Column(Integer, ForeignKey("executions.id", ondelete="CASCADE"), unique=True, index=True, nullable=False)
    status = Column(String(20), nullable=False, default="completed")  # completed, draft
    blind_mode_used = Column(Boolean, nullable=False, default=False)
    entry_rating = Column(Integer, nullable=True)  # 1-5
    discipline_rating = Column(Integer, nullable=True)  # 1-5
    management_rating = Column(Integer, nullable=True)  # 1-5
    psychology_rating = Column(Integer, nullable=True)  # 1-5
    exit_rating = Column(Integer, nullable=True)  # 1-5
    answers = Column(Text, nullable=True)
    key_takeaway = Column(Text, nullable=True)
    action_items = Column(Text, nullable=True)
    form_version = Column(Integer, nullable=False, default=1)
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now(), nullable=False)

    execution = relationship("Execution", back_populates="delayed_review")

