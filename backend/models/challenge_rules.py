from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    Integer,
    String,
    Float,
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    JSON,
    Text,
)
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship, validates
from sqlalchemy.exc import IntegrityError

from backend.database import Base
from backend.schemas.challenge_rules import validate_parameter_dictionary


class ChallengeRuleVersion(Base):
    """
    Immutable published version of a Prop Firm Challenge Rule Definition.
    Uses 4-state rule value semantics within validated JSON parameters.

    Field Conventions:
    - rule_version_id: Unique human-readable code/slug (e.g. 'ftmo_100k_standard_phase_1_v1').
    - phase_id: Target phase identifier (e.g. 'phase_1', 'phase_2', 'funded').
    - provider_id: Firm provider key (e.g. 'FTMO', 'FundingPips').
    - program_id: Program code (e.g. 'standard', 'aggressive').
    """
    __tablename__ = "challenge_rule_versions"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    rule_version_id = Column(String(120), unique=True, index=True, nullable=False)
    provider_id = Column(String(50), index=True, nullable=False)
    program_id = Column(String(50), index=True, nullable=False)
    phase_id = Column(String(50), index=True, nullable=False)
    revision_number = Column(Integer, nullable=False, default=1)
    effective_from = Column(Date, nullable=False)
    effective_to = Column(Date, nullable=True)
    grandfathering_policy = Column(String(50), nullable=False, default="strictly_grandfathered")
    verification_status = Column(String(50), nullable=False, default="draft_unverified")
    is_published = Column(Boolean, nullable=False, default=False)
    published_at = Column(DateTime, nullable=True)
    superseded_by = Column(String(120), nullable=True)
    parameters = Column(JSON, nullable=False)
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now(), nullable=False)

    sources = relationship(
        "RuleSourceReference",
        back_populates="rule_version",
        cascade="all, delete-orphan",
    )
    applied_profiles = relationship(
        "AccountChallengeProfile",
        back_populates="applied_rule_version",
        passive_deletes=True,
    )

    @validates("parameters")
    def validate_params(self, key, value):
        if self.is_published:
            raise ValueError("Cannot mutate parameters of an immutable published ChallengeRuleVersion.")
        if value is not None:
            return validate_parameter_dictionary(value, allow_custom_keys=True)
        return value

    @validates("rule_version_id", "provider_id", "program_id", "phase_id", "effective_from")
    def validate_immutable_attributes(self, key, value):
        if self.is_published:
            existing = getattr(self, key, None)
            if existing is not None and existing != value:
                raise ValueError(
                    f"Cannot modify '{key}' on an immutable published ChallengeRuleVersion."
                )
        return value

    def publish(self) -> None:
        """Mark the rule version as immutable and published."""
        self.is_published = True
        self.published_at = datetime.now(timezone.utc)


class RuleSourceReference(BaseModel := Base):
    """
    Granular citation of an official contract clause or FAQ source for a rule version or specific parameter.
    """
    __tablename__ = "rule_source_references"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    source_id = Column(String(80), index=True, nullable=False)
    rule_version_id = Column(
        Integer,
        ForeignKey("challenge_rule_versions.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    parameter_key = Column(String(60), nullable=True)
    source_type = Column(String(50), nullable=False)
    source_url = Column(String(500), nullable=False)
    document_clause = Column(String(255), nullable=True)
    captured_at = Column(DateTime, nullable=False)
    verified_at = Column(DateTime, nullable=True)
    verified_by = Column(String(100), nullable=True)
    created_at = Column(DateTime, server_default=func.now(), nullable=False)

    rule_version = relationship("ChallengeRuleVersion", back_populates="sources")


class AccountChallengeProfile(BaseModel := Base):
    """
    1:1 association between an Account and its Prop Firm Challenge terms.
    Protects historical conditions via is_rule_pinned and tracks applicability.
    """
    __tablename__ = "account_challenge_profiles"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    account_id = Column(
        Integer,
        ForeignKey("accounts.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )
    provider_id = Column(String(50), nullable=False)
    program_id = Column(String(50), nullable=False)
    phase_id = Column(String(50), nullable=False)
    applied_rule_version_id = Column(
        Integer,
        ForeignKey("challenge_rule_versions.id", ondelete="RESTRICT"),
        index=True,
        nullable=True,
    )
    account_size = Column(Float, nullable=False)
    purchase_date = Column(Date, nullable=True)
    activation_date = Column(Date, nullable=True)
    applicability_status = Column(String(50), nullable=False, default="needs_verification")
    is_rule_pinned = Column(Boolean, nullable=False, default=True)
    custom_overrides = Column(JSON, nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime, server_default=func.now(), nullable=False)
    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now(), nullable=False)

    account = relationship("Account", back_populates="challenge_profile")
    applied_rule_version = relationship("ChallengeRuleVersion", back_populates="applied_profiles")

    @validates("custom_overrides")
    def validate_overrides(self, key, value):
        if value is not None:
            return validate_parameter_dictionary(value, allow_custom_keys=True)
        return value
