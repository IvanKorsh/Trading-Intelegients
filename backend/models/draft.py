from sqlalchemy import Column, Integer, String, Text, DateTime, ForeignKey
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship

from backend.database import Base

class Draft(Base):
    __tablename__ = "drafts"

    draft_id = Column(String, primary_key=True, index=True)
    payload_json = Column(Text, nullable=False)
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now(), nullable=False)

    draft_attachments = relationship("DraftAttachment", back_populates="draft", cascade="all, delete-orphan")

class DraftAttachment(Base):
    __tablename__ = "draft_attachments"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    draft_id = Column(String, ForeignKey("drafts.draft_id", ondelete="CASCADE"), nullable=False, index=True)
    attachment_id = Column(Integer, ForeignKey("attachments.id", ondelete="CASCADE"), nullable=False, index=True)

    draft = relationship("Draft", back_populates="draft_attachments")
    attachment = relationship("Attachment", back_populates="draft_attachments")
