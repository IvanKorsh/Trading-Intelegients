from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, Text
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship

from backend.database import Base

class ImportBatch(Base):
    __tablename__ = "import_batches"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    filename = Column(String(255), nullable=False)
    file_format = Column(String(20), nullable=False)
    file_size = Column(Integer, nullable=False)
    file_hash = Column(String(64), nullable=False)
    status = Column(String(30), nullable=False, default="uploaded")  # uploaded, mapped, dry_run, completed, rolled_back, failed
    total_rows = Column(Integer, nullable=False, default=0)
    imported_ideas_count = Column(Integer, nullable=False, default=0)
    imported_executions_count = Column(Integer, nullable=False, default=0)
    skipped_count = Column(Integer, nullable=False, default=0)
    mapping_config = Column(Text, nullable=True)
    pre_backup_path = Column(String(255), nullable=True)
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now(), nullable=False)

    records = relationship("ImportRecord", back_populates="batch", cascade="all, delete-orphan")

class ImportRecord(Base):
    __tablename__ = "import_records"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    batch_id = Column(Integer, ForeignKey("import_batches.id", ondelete="CASCADE"), nullable=False, index=True)
    row_index = Column(Integer, nullable=False)
    source_id = Column(String(100), nullable=True, index=True)
    raw_data = Column(Text, nullable=False)
    normalized_data = Column(Text, nullable=True)
    status = Column(String(20), nullable=False, default="pending")  # pending, valid, warning, imported, skipped, rolled_back, error
    warning_messages = Column(Text, nullable=True)
    created_idea_id = Column(Integer, ForeignKey("trading_ideas.id", ondelete="SET NULL"), nullable=True, index=True)
    created_execution_id = Column(Integer, ForeignKey("executions.id", ondelete="SET NULL"), nullable=True, index=True)
    created_at = Column(DateTime, server_default=func.now(), nullable=False)

    batch = relationship("ImportBatch", back_populates="records")
    idea = relationship("TradingIdea", foreign_keys=[created_idea_id])
    execution = relationship("Execution", foreign_keys=[created_execution_id])
