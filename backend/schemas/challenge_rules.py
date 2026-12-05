import re
from datetime import date, datetime
from enum import Enum
from typing import Any, Dict, List, Optional, Union
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class RuleParamState(str, Enum):
    KNOWN = "known"
    UNLIMITED = "unlimited"
    UNKNOWN = "unknown"
    NOT_APPLICABLE = "not_applicable"


class GrandfatheringPolicy(str, Enum):
    STRICTLY_GRANDFATHERED = "strictly_grandfathered"
    RETROACTIVE_MANDATORY = "retroactive_mandatory"
    RETROACTIVE_BENEFICIAL = "retroactive_beneficial"
    UNKNOWN_POLICY = "unknown_policy"


class VerificationStatus(str, Enum):
    HUMAN_VERIFIED = "human_verified"
    DRAFT_UNVERIFIED = "draft_unverified"
    DISPUTED = "disputed"


class ApplicabilityStatus(str, Enum):
    ACTIVE_CONFIRMED = "active_confirmed"
    NEEDS_VERIFICATION = "needs_verification"
    OVERRIDDEN = "overridden"


class SourceType(str, Enum):
    OFFICIAL_CONTRACT = "official_contract"
    OFFICIAL_FAQ = "official_faq"
    OFFICIAL_ANNOUNCEMENT = "official_announcement"
    COMMUNITY_REPORT = "community_report"


class RestrictionDirection(str, Enum):
    MORE_RESTRICTIVE = "more_restrictive"
    LESS_RESTRICTIVE = "less_restrictive"
    NEUTRAL = "neutral"
    UNCERTAIN = "uncertain"


class ChangeSeverity(str, Enum):
    CRITICAL = "critical"
    MAJOR = "major"
    MINOR = "minor"
    INFORMATIONAL = "informational"


# Standard known rule parameter keys
STANDARD_RULE_KEYS = {
    "profit_target_pct",
    "profit_target_amount",
    "daily_loss_limit_pct",
    "daily_loss_limit_amount",
    "max_loss_limit_pct",
    "max_loss_limit_amount",
    "drawdown_calc_type",
    "daily_loss_reference",
    "daily_reset_timezone",
    "daily_reset_time",
    "min_trading_days",
    "max_trading_days",
    "news_trading_holding",
    "news_window_minutes",
    "weekend_holding",
    "overnight_holding",
    "ea_allowed",
    "max_leverage",
    "consistency_rule",
    "inactivity_days_limit",
}


class RuleParameterValue(BaseModel):
    state: RuleParamState
    numeric_value: Optional[float] = None
    text_value: Optional[str] = None
    boolean_value: Optional[bool] = None
    unit: Optional[str] = None
    source_ref_id: Optional[str] = None
    note: Optional[str] = None

    @model_validator(mode="after")
    def validate_state_consistency(self) -> "RuleParameterValue":
        if self.state == RuleParamState.KNOWN:
            values_set = sum(
                x is not None
                for x in [self.numeric_value, self.text_value, self.boolean_value]
            )
            if values_set != 1:
                raise ValueError(
                    "When state is 'known', exactly one of numeric_value, text_value, or boolean_value must be provided."
                )
        else:
            # When state is unlimited, unknown, or not_applicable: values must be None
            if (
                self.numeric_value is not None
                or self.text_value is not None
                or self.boolean_value is not None
            ):
                raise ValueError(
                    f"When state is '{self.state.value}', numeric_value, text_value, and boolean_value must all be null."
                )
        return self


def validate_parameter_dictionary(
    params: Dict[str, Any], allow_custom_keys: bool = True
) -> Dict[str, Dict[str, Any]]:
    """
    Validates a raw dictionary of rule parameters against RuleParameterValue models.
    Rejects malformed keys or invalid payloads.
    """
    if not isinstance(params, dict):
        raise ValueError("Parameters must be a dictionary.")

    validated: Dict[str, Dict[str, Any]] = {}
    valid_key_pattern = re.compile(r"^[a-z0-9_]{3,60}$")

    for key, val in params.items():
        if not isinstance(key, str) or not valid_key_pattern.match(key):
            raise ValueError(
                f"Invalid parameter key '{key}'. Must be lower-case alphanumeric with underscores (3-60 chars)."
            )

        if not allow_custom_keys and key not in STANDARD_RULE_KEYS:
            raise ValueError(f"Unrecognized parameter key '{key}' is not allowed.")

        if isinstance(val, dict):
            parsed = RuleParameterValue(**val)
            validated[key] = parsed.model_dump()
        elif isinstance(val, RuleParameterValue):
            validated[key] = val.model_dump()
        else:
            raise ValueError(
                f"Parameter value for key '{key}' must be a dictionary or RuleParameterValue object."
            )

    return validated


# ============================================================================
# Rule Source References
# ============================================================================

class RuleSourceReferenceCreate(BaseModel):
    source_id: str = Field(..., min_length=3, max_length=80)
    parameter_key: Optional[str] = Field(None, max_length=60)
    source_type: SourceType
    source_url: str = Field(..., min_length=5, max_length=500)
    document_clause: Optional[str] = Field(None, max_length=255)
    captured_at: Optional[datetime] = None
    verified_at: Optional[datetime] = None
    verified_by: Optional[str] = Field(None, max_length=100)


class RuleSourceReferenceResponse(BaseModel):
    id: int
    source_id: str
    rule_version_id: int
    parameter_key: Optional[str] = None
    source_type: str
    source_url: str
    document_clause: Optional[str] = None
    captured_at: datetime
    verified_at: Optional[datetime] = None
    verified_by: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ============================================================================
# Rule Versions
# ============================================================================

class ChallengeRuleVersionCreate(BaseModel):
    rule_version_id: Optional[str] = Field(None, max_length=120)
    provider_id: str = Field(..., min_length=2, max_length=50)
    program_id: str = Field(..., min_length=2, max_length=50)
    phase_id: str = Field(..., min_length=2, max_length=50)
    revision_number: int = Field(default=1, ge=1)
    effective_from: date
    effective_to: Optional[date] = None
    grandfathering_policy: GrandfatheringPolicy = GrandfatheringPolicy.STRICTLY_GRANDFATHERED
    verification_status: VerificationStatus = VerificationStatus.DRAFT_UNVERIFIED
    parameters: Dict[str, Any]
    is_published: bool = False
    sources: Optional[List[RuleSourceReferenceCreate]] = None

    @field_validator("provider_id", "program_id", "phase_id")
    @classmethod
    def validate_identifier_slug(cls, v: str) -> str:
        slug = v.strip().lower()
        if not re.match(r"^[a-z0-9_-]{2,50}$", slug):
            raise ValueError(
                f"Identifier '{v}' must be 2-50 chars containing lowercase alphanumeric, underscores or hyphens."
            )
        return slug

    @field_validator("parameters")
    @classmethod
    def validate_params(cls, v: Dict[str, Any]) -> Dict[str, Any]:
        return validate_parameter_dictionary(v, allow_custom_keys=True)


class ChallengeRuleVersionUpdate(BaseModel):
    effective_from: Optional[date] = None
    effective_to: Optional[date] = None
    grandfathering_policy: Optional[GrandfatheringPolicy] = None
    verification_status: Optional[VerificationStatus] = None
    parameters: Optional[Dict[str, Any]] = None

    @field_validator("parameters")
    @classmethod
    def validate_params(cls, v: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        if v is not None:
            return validate_parameter_dictionary(v, allow_custom_keys=True)
        return None


class ChallengeRuleVersionResponse(BaseModel):
    id: int
    rule_version_id: str
    provider_id: str
    program_id: str
    phase_id: str
    revision_number: int
    effective_from: date
    effective_to: Optional[date] = None
    grandfathering_policy: str
    verification_status: str
    is_published: bool
    published_at: Optional[datetime] = None
    superseded_by: Optional[str] = None
    parameters: Dict[str, Any]
    created_at: datetime
    updated_at: datetime
    sources: List[RuleSourceReferenceResponse] = []

    model_config = ConfigDict(from_attributes=True)


# ============================================================================
# Catalog & Hierarchy
# ============================================================================

class PhaseCatalogItem(BaseModel):
    phase_id: str
    latest_version_id: Optional[str] = None
    versions_count: int


class ProgramCatalogItem(BaseModel):
    program_id: str
    phases: List[PhaseCatalogItem]


class ProviderCatalogItem(BaseModel):
    provider_id: str
    programs: List[ProgramCatalogItem]
    total_versions: int


class RulesCatalogResponse(BaseModel):
    providers: List[ProviderCatalogItem]


# ============================================================================
# Version Comparison (Diff)
# ============================================================================

class RuleParameterDiff(BaseModel):
    parameter_key: str
    old_value: Optional[Dict[str, Any]] = None
    new_value: Optional[Dict[str, Any]] = None
    change_type: str  # "added", "removed", "modified", "unchanged"
    restriction_direction: RestrictionDirection
    severity: ChangeSeverity
    description: str
    old_sources: List[Dict[str, Any]] = []
    new_sources: List[Dict[str, Any]] = []


class VersionComparisonResponse(BaseModel):
    from_rule_version_id: str
    to_rule_version_id: str
    provider_id: str
    program_id: str
    phase_id: str
    differences: List[RuleParameterDiff]
    overall_direction: RestrictionDirection
    highest_severity: ChangeSeverity
    applicability_confidence: str  # "high", "medium", "low", "uncertain"
    summary: str
    is_cross_program: bool = False
    cross_program_reason: Optional[str] = None


# ============================================================================
# Applicability Engine
# ============================================================================

class ApplicabilityEvaluationResult(BaseModel):
    account_id: Optional[int] = None
    rule_version_id: str
    status: str  # "applicable", "not_applicable", "needs_verification"
    reason: str
    is_pinned_match: bool
    grandfathering_applied: str
    confidence: str  # "high", "medium", "low"
    details: Dict[str, Any] = {}


# ============================================================================
# Account Challenge Profile
# ============================================================================

class AccountChallengeProfileCreate(BaseModel):
    account_id: int
    provider_id: str = Field(..., min_length=2, max_length=50)
    program_id: str = Field(..., min_length=2, max_length=50)
    phase_id: str = Field(..., min_length=2, max_length=50)
    applied_rule_version_id: Optional[int] = None
    account_size: float = Field(..., gt=0.0)
    purchase_date: Optional[date] = None
    activation_date: Optional[date] = None
    applicability_status: ApplicabilityStatus = ApplicabilityStatus.NEEDS_VERIFICATION
    is_rule_pinned: bool = True
    custom_overrides: Optional[Dict[str, Any]] = None
    notes: Optional[str] = None

    @field_validator("provider_id", "program_id", "phase_id")
    @classmethod
    def validate_identifier_slug(cls, v: str) -> str:
        slug = v.strip().lower()
        if not re.match(r"^[a-z0-9_-]{2,50}$", slug):
            raise ValueError(
                f"Identifier '{v}' must be 2-50 chars containing lowercase alphanumeric, underscores or hyphens."
            )
        return slug

    @field_validator("custom_overrides")
    @classmethod
    def validate_overrides(cls, v: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        if v is None:
            return None
        return validate_parameter_dictionary(v, allow_custom_keys=True)


class AccountChallengeProfileUpdate(BaseModel):
    provider_id: Optional[str] = None
    program_id: Optional[str] = None
    phase_id: Optional[str] = None
    account_size: Optional[float] = Field(None, gt=0.0)
    purchase_date: Optional[date] = None
    activation_date: Optional[date] = None
    applicability_status: Optional[ApplicabilityStatus] = None
    is_rule_pinned: Optional[bool] = None
    custom_overrides: Optional[Dict[str, Any]] = None
    notes: Optional[str] = None

    @field_validator("provider_id", "program_id", "phase_id")
    @classmethod
    def validate_identifier_slug(cls, v: Optional[str]) -> Optional[str]:
        if v is not None:
            slug = v.strip().lower()
            if not re.match(r"^[a-z0-9_-]{2,50}$", slug):
                raise ValueError(
                    f"Identifier '{v}' must be 2-50 chars containing lowercase alphanumeric, underscores or hyphens."
                )
            return slug
        return None

    @field_validator("custom_overrides")
    @classmethod
    def validate_overrides(cls, v: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        if v is not None:
            return validate_parameter_dictionary(v, allow_custom_keys=True)
        return None


class AccountChallengeProfileResponse(BaseModel):
    id: int
    account_id: int
    account_name: Optional[str] = None
    provider_id: str
    program_id: str
    phase_id: str
    applied_rule_version_id: Optional[int] = None
    applied_rule_version_slug: Optional[str] = None
    account_size: float
    purchase_date: Optional[date] = None
    activation_date: Optional[date] = None
    applicability_status: str
    is_rule_pinned: bool
    custom_overrides: Optional[Dict[str, Any]] = None
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class AppliedRulesResponse(BaseModel):
    account_id: int
    applied_rule_version_id: Optional[int] = None
    applied_rule_version_slug: Optional[str] = None
    is_rule_pinned: bool
    effective_parameters: Dict[str, Any]
    overridden_keys: List[str]
    applicability_status: str


class AvailableUpdateItem(BaseModel):
    rule_version_id: str
    revision_number: int
    effective_from: date
    effective_to: Optional[date] = None
    is_published: bool
    applicability: ApplicabilityEvaluationResult
    comparison_summary: Optional[VersionComparisonResponse] = None


class AvailableUpdatesResponse(BaseModel):
    account_id: int
    current_rule_version_id: Optional[str] = None
    is_rule_pinned: bool
    updates: List[AvailableUpdateItem]


class SelectVersionRequest(BaseModel):
    rule_version_id: Union[int, str]
    is_rule_pinned: Optional[bool] = None
    override_pin: bool = False
    notes: Optional[str] = None


class VerifyVersionRequest(BaseModel):
    verification_status: VerificationStatus
    verified_by: str = Field(..., min_length=2, max_length=100)
    notes: Optional[str] = None


class PinToggleRequest(BaseModel):
    is_rule_pinned: bool


class ConfirmApplicabilityRequest(BaseModel):
    notes: Optional[str] = None


# ============================================================================
# 5. Official Rule Discovery Schemas
# ============================================================================

class RuleDiscoveryStatus(str, Enum):
    VERIFIED = "VERIFIED"
    CONFLICT = "CONFLICT"
    UNVERIFIED = "UNVERIFIED"
    SOURCE_UNAVAILABLE = "SOURCE_UNAVAILABLE"
    NOT_FOUND = "NOT_FOUND"


class RuleSourceOrigin(str, Enum):
    LIVE_OFFICIAL_DOC = "LIVE_OFFICIAL_DOC"
    CURATED_REGISTRY = "CURATED_REGISTRY"
    HISTORICAL_ARCHIVE = "HISTORICAL_ARCHIVE"
    USER_SUBMITTED = "USER_SUBMITTED"


class SourceVerificationState(str, Enum):
    LIVE_CONFIRMED = "LIVE_CONFIRMED"
    SOURCE_UNAVAILABLE = "SOURCE_UNAVAILABLE"
    CACHED_UNCONFIRMED = "CACHED_UNCONFIRMED"
    MISMATCH_DETECTED = "MISMATCH_DETECTED"


class DiscoveredParameterItem(BaseModel):
    parameter_key: str
    parameter_name: str
    current_value: Optional[Dict[str, Any]] = None
    discovered_value: Optional[Dict[str, Any]] = None
    status: RuleDiscoveryStatus
    source_origin: RuleSourceOrigin = RuleSourceOrigin.CURATED_REGISTRY
    source_verification_state: SourceVerificationState = SourceVerificationState.CACHED_UNCONFIRMED
    is_live_verified: bool = False
    source_url: Optional[str] = None
    source_title: Optional[str] = None
    document_clause: Optional[str] = None
    proof_quote: Optional[str] = None
    verified_date: Optional[date] = None
    last_retrieved_at: Optional[datetime] = None
    effective_date: Optional[date] = None
    confidence: str = "high"
    notes: Optional[str] = None
    difference_description: Optional[str] = None


class DiscoveredRuleEdition(BaseModel):
    edition_id: str
    edition_name: str
    is_current: bool = True
    effective_from: Optional[date] = None
    effective_to: Optional[date] = None
    provider_id: str
    program_id: str
    phase_id: str
    parameters: List[DiscoveredParameterItem]
    overall_status: RuleDiscoveryStatus
    source_origin: RuleSourceOrigin = RuleSourceOrigin.CURATED_REGISTRY
    source_verification_state: SourceVerificationState = SourceVerificationState.CACHED_UNCONFIRMED
    is_live_verified: bool = False
    last_retrieved_at: Optional[datetime] = None
    verification_notes: Optional[str] = None
    summary: str
    sources_count: int = 0
    conflicts_count: int = 0


class RuleDiscoveryRequest(BaseModel):
    provider_id: str
    program_id: str
    phase_id: str
    account_id: Optional[int] = None
    account_size: Optional[float] = None
    purchase_date: Optional[date] = None
    activation_date: Optional[date] = None
    custom_source_url: Optional[str] = None
    force_live_verification: bool = False


class RuleDiscoveryResponse(BaseModel):
    provider_id: str
    program_id: str
    phase_id: str
    discovered_at: datetime
    search_query_used: str
    source_domains_queried: List[str]
    live_probe_attempted: bool = True
    live_probe_successful: bool = False
    live_probe_status: str = "SOURCE_UNAVAILABLE"
    editions: List[DiscoveredRuleEdition]
    selected_edition_id: Optional[str] = None
    warning_messages: List[str] = []
    error_message: Optional[str] = None
    execution_time_ms: float


class ApplyDiscoveredRulesRequest(BaseModel):
    edition_id: str
    selected_parameter_keys: Optional[List[str]] = None
    resolve_conflicts: bool = False
    notes: Optional[str] = None


class ApplyDiscoveredRulesResponse(BaseModel):
    success: bool
    account_id: int
    applied_parameters_count: int
    updated_overrides: Dict[str, Any]
    audit_note: str
