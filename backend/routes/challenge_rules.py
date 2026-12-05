import logging
from datetime import date
from typing import List, Optional, Union
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models.challenge_rules import AccountChallengeProfile
from backend.schemas.challenge_rules import (
    AccountChallengeProfileCreate,
    AccountChallengeProfileResponse,
    AccountChallengeProfileUpdate,
    ApplicabilityEvaluationResult,
    AppliedRulesResponse,
    AvailableUpdatesResponse,
    ChallengeRuleVersionCreate,
    ChallengeRuleVersionResponse,
    ChallengeRuleVersionUpdate,
    ConfirmApplicabilityRequest,
    PinToggleRequest,
    RuleSourceReferenceCreate,
    RuleSourceReferenceResponse,
    RulesCatalogResponse,
    SelectVersionRequest,
    VerifyVersionRequest,
    VersionComparisonResponse,
    RuleDiscoveryRequest,
    RuleDiscoveryResponse,
    ApplyDiscoveredRulesRequest,
    ApplyDiscoveredRulesResponse,
)
from backend.services.challenge_rules_service import ChallengeRulesService
from backend.services.rule_discovery_service import RuleDiscoveryService

logger = logging.getLogger(__name__)

router = APIRouter(tags=["Challenge Rules Registry"])


def _to_profile_response(profile: AccountChallengeProfile) -> AccountChallengeProfileResponse:
    """Helper to convert AccountChallengeProfile ORM instance to Pydantic response."""
    return AccountChallengeProfileResponse(
        id=profile.id,
        account_id=profile.account_id,
        account_name=profile.account.name if profile.account else None,
        provider_id=profile.provider_id,
        program_id=profile.program_id,
        phase_id=profile.phase_id,
        applied_rule_version_id=profile.applied_rule_version_id,
        applied_rule_version_slug=profile.applied_rule_version.rule_version_id if profile.applied_rule_version else None,
        account_size=profile.account_size,
        purchase_date=profile.purchase_date,
        activation_date=profile.activation_date,
        applicability_status=profile.applicability_status,
        is_rule_pinned=profile.is_rule_pinned,
        custom_overrides=profile.custom_overrides,
        notes=profile.notes,
        created_at=profile.created_at,
        updated_at=profile.updated_at,
    )


# ============================================================================
# 1. Rules Registry Endpoints
# ============================================================================

@router.get(
    "/challenge-rules/catalog",
    response_model=RulesCatalogResponse,
    summary="Get structured tree of providers, programs, phases and versions",
)
def get_catalog(db: Session = Depends(get_db)):
    return ChallengeRulesService.get_catalog(db)


@router.get(
    "/challenge-rules/versions",
    response_model=List[ChallengeRuleVersionResponse],
    summary="List rule versions with optional filtering",
)
def list_versions(
    provider_id: Optional[str] = Query(None, description="Filter by provider ID"),
    program_id: Optional[str] = Query(None, description="Filter by program ID"),
    phase_id: Optional[str] = Query(None, description="Filter by phase ID"),
    is_published: Optional[bool] = Query(None, description="Filter by publication status"),
    db: Session = Depends(get_db),
):
    versions = ChallengeRulesService.list_versions(
        db,
        provider_id=provider_id,
        program_id=program_id,
        phase_id=phase_id,
        is_published=is_published,
    )
    return versions


@router.post(
    "/challenge-rules/versions",
    response_model=ChallengeRuleVersionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new draft rule version",
)
def create_version(data: ChallengeRuleVersionCreate, db: Session = Depends(get_db)):
    try:
        rule_ver = ChallengeRulesService.create_version(db, data)
        return rule_ver
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))


@router.get(
    "/challenge-rules/versions/{identifier}",
    response_model=ChallengeRuleVersionResponse,
    summary="Get specific rule version by numeric ID or slug",
)
def get_version(identifier: str, db: Session = Depends(get_db)):
    rule_ver = ChallengeRulesService.get_version_by_id_or_slug(db, identifier)
    if not rule_ver:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Rule version '{identifier}' not found.",
        )
    return rule_ver


@router.put(
    "/challenge-rules/versions/{identifier}",
    response_model=ChallengeRuleVersionResponse,
    summary="Update an unpublished draft rule version",
)
def update_version(identifier: str, data: ChallengeRuleVersionUpdate, db: Session = Depends(get_db)):
    try:
        rule_ver = ChallengeRulesService.update_version(db, identifier, data)
        return rule_ver
    except ValueError as e:
        err_msg = str(e)
        if "not found" in err_msg.lower():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=err_msg)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=err_msg)


@router.post(
    "/challenge-rules/versions/{identifier}/publish",
    response_model=ChallengeRuleVersionResponse,
    summary="Publish a verified draft rule version to make it immutable",
)
def publish_version(identifier: str, db: Session = Depends(get_db)):
    try:
        rule_ver = ChallengeRulesService.publish_version(db, identifier)
        return rule_ver
    except ValueError as e:
        err_msg = str(e)
        if "not found" in err_msg.lower():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=err_msg)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=err_msg)


@router.post(
    "/challenge-rules/versions/{identifier}/verify",
    response_model=ChallengeRuleVersionResponse,
    summary="Explicitly set human or community verification status for a rule version",
)
def verify_version(
    identifier: str,
    data: VerifyVersionRequest,
    db: Session = Depends(get_db),
):
    try:
        rule_ver = ChallengeRulesService.verify_version(
            db,
            identifier,
            status=data.verification_status,
            verified_by=data.verified_by,
            notes=data.notes,
        )
        return rule_ver
    except ValueError as e:
        err_msg = str(e)
        if "not found" in err_msg.lower():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=err_msg)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=err_msg)


@router.get(
    "/challenge-rules/versions/{identifier}/history",
    response_model=List[ChallengeRuleVersionResponse],
    summary="Get chronological revision history for the same program and phase",
)
def get_version_history(identifier: str, db: Session = Depends(get_db)):
    try:
        history = ChallengeRulesService.get_version_history(db, identifier)
        return history
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@router.post(
    "/challenge-rules/versions/{identifier}/sources",
    response_model=RuleSourceReferenceResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add an official source citation to a draft rule version",
)
def add_source_reference(
    identifier: str,
    data: RuleSourceReferenceCreate,
    db: Session = Depends(get_db),
):
    try:
        src = ChallengeRulesService.add_source_reference(db, identifier, data)
        return src
    except ValueError as e:
        err_msg = str(e)
        if "not found" in err_msg.lower():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=err_msg)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=err_msg)


# ============================================================================
# 2. Version Comparison & Standalone Applicability
# ============================================================================

@router.get(
    "/challenge-rules/compare",
    response_model=VersionComparisonResponse,
    summary="Compare two rule versions and produce structured parameter diff",
)
def compare_versions(
    from_version: str = Query(..., description="Source rule version ID or slug"),
    to_version: str = Query(..., description="Target rule version ID or slug"),
    allow_cross_program: bool = Query(False, description="Explicit flag allowing cross-program comparison"),
    cross_program_reason: Optional[str] = Query(None, description="Documented rationale for cross-program comparison"),
    db: Session = Depends(get_db),
):
    from_ver = ChallengeRulesService.get_version_by_id_or_slug(db, from_version)
    if not from_ver:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"From rule version '{from_version}' not found.",
        )

    to_ver = ChallengeRulesService.get_version_by_id_or_slug(db, to_version)
    if not to_ver:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"To rule version '{to_version}' not found.",
        )

    try:
        return ChallengeRulesService.compare_versions(
            db,
            from_ver,
            to_ver,
            allow_cross_program=allow_cross_program,
            cross_program_reason=cross_program_reason,
        )
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))



@router.get(
    "/challenge-rules/evaluate",
    response_model=ApplicabilityEvaluationResult,
    summary="Evaluate applicability of a rule version for a target date or account",
)
def evaluate_rule_applicability(
    version_id: str = Query(..., description="Rule version ID or slug to evaluate"),
    account_id: Optional[int] = Query(None, description="Optional account ID to evaluate against"),
    target_date: Optional[date] = Query(None, description="Optional date to evaluate against"),
    db: Session = Depends(get_db),
):
    rule_ver = ChallengeRulesService.get_version_by_id_or_slug(db, version_id)
    if not rule_ver:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Rule version '{version_id}' not found.",
        )

    profile = None
    if account_id is not None:
        profile = ChallengeRulesService.get_profile_by_account_id(db, account_id)
        if not profile:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Challenge profile for account {account_id} not found.",
            )

    return ChallengeRulesService.evaluate_applicability(
        rule_ver=rule_ver,
        profile=profile,
        account_date=target_date,
    )


# ============================================================================
# 3. Account Challenge Profile Endpoints
# ============================================================================

@router.get(
    "/accounts/{account_id}/challenge-profile",
    response_model=AccountChallengeProfileResponse,
    summary="Get challenge profile for an account",
)
def get_challenge_profile(account_id: int, db: Session = Depends(get_db)):
    profile = ChallengeRulesService.get_profile_by_account_id(db, account_id)
    if not profile:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Challenge profile for account {account_id} not found.",
        )
    return _to_profile_response(profile)


@router.post(
    "/accounts/{account_id}/challenge-profile",
    response_model=AccountChallengeProfileResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create challenge profile for an account",
)
def create_challenge_profile(
    account_id: int,
    data: AccountChallengeProfileCreate,
    db: Session = Depends(get_db),
):
    if data.account_id != account_id:
        data = data.model_copy(update={"account_id": account_id})

    try:
        profile = ChallengeRulesService.create_profile(db, data)
        return _to_profile_response(profile)
    except ValueError as e:
        err_msg = str(e)
        if "does not exist" in err_msg.lower():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=err_msg)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=err_msg)


@router.put(
    "/accounts/{account_id}/challenge-profile",
    response_model=AccountChallengeProfileResponse,
    summary="Update challenge profile for an account",
)
def update_challenge_profile(
    account_id: int,
    data: AccountChallengeProfileUpdate,
    db: Session = Depends(get_db),
):
    try:
        profile = ChallengeRulesService.update_profile(db, account_id, data)
        return _to_profile_response(profile)
    except ValueError as e:
        err_msg = str(e)
        if "not found" in err_msg.lower():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=err_msg)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=err_msg)


@router.post(
    "/accounts/{account_id}/challenge-profile/select-version",
    response_model=AccountChallengeProfileResponse,
    summary="Select and apply a specific rule version to an account, preserving custom overrides",
)
def select_rule_version(
    account_id: int,
    data: SelectVersionRequest,
    db: Session = Depends(get_db),
):
    try:
        profile = ChallengeRulesService.select_rule_version(
            db,
            account_id=account_id,
            version_identifier=data.rule_version_id,
            pin=data.is_rule_pinned,
            override_pin=data.override_pin,
            notes=data.notes,
        )
        return _to_profile_response(profile)
    except ValueError as e:
        err_msg = str(e)
        if "not found" in err_msg.lower() or "does not exist" in err_msg.lower():
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=err_msg)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=err_msg)


@router.post(
    "/accounts/{account_id}/challenge-profile/pin",
    response_model=AccountChallengeProfileResponse,
    summary="Toggle pinned status of applied rule version on account",
)
def toggle_profile_pin(
    account_id: int,
    data: PinToggleRequest,
    db: Session = Depends(get_db),
):
    try:
        profile = ChallengeRulesService.toggle_pin(db, account_id, data.is_rule_pinned)
        return _to_profile_response(profile)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@router.get(
    "/accounts/{account_id}/challenge-profile/applied-rules",
    response_model=AppliedRulesResponse,
    summary="Get effective rules for an account (base rules + merged custom overrides)",
)
def get_applied_rules(account_id: int, db: Session = Depends(get_db)):
    try:
        return ChallengeRulesService.get_applied_rules(db, account_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@router.get(
    "/accounts/{account_id}/challenge-profile/available-updates",
    response_model=AvailableUpdatesResponse,
    summary="Discover candidate rule version updates and evaluate applicability",
)
def get_available_updates(account_id: int, db: Session = Depends(get_db)):
    try:
        return ChallengeRulesService.get_available_updates(db, account_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


@router.post(
    "/accounts/{account_id}/challenge-profile/confirm-applicability",
    response_model=AccountChallengeProfileResponse,
    summary="Manually confirm applicability of applied rules with audit note",
)
def confirm_applicability(
    account_id: int,
    data: ConfirmApplicabilityRequest,
    db: Session = Depends(get_db),
):
    try:
        profile = ChallengeRulesService.confirm_applicability(db, account_id, notes=data.notes)
        return _to_profile_response(profile)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))


# ============================================================================
# 4. Official Rules Discovery Endpoints
# ============================================================================

@router.post(
    "/challenge-rules/discover",
    response_model=RuleDiscoveryResponse,
    summary="Discover official rules from verified repositories and compare against account rules",
)
def discover_challenge_rules(
    req: RuleDiscoveryRequest,
    db: Session = Depends(get_db),
):
    try:
        return RuleDiscoveryService.discover_rules(db, req)
    except Exception as e:
        logger.exception("Rule discovery failed: %s", e)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Rule discovery failed: {str(e)}",
        )


@router.post(
    "/accounts/{account_id}/challenge-profile/apply-discovered",
    response_model=ApplyDiscoveredRulesResponse,
    summary="Apply discovered official rules parameters to account challenge profile",
)
def apply_discovered_rules(
    account_id: int,
    req: ApplyDiscoveredRulesRequest,
    db: Session = Depends(get_db),
):
    try:
        return RuleDiscoveryService.apply_discovered_rules(db, account_id, req)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
    except Exception as e:
        logger.exception("Failed to apply discovered rules: %s", e)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to apply discovered rules: {str(e)}",
        )

