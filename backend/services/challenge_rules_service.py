import re
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional, Tuple, Union
from sqlalchemy.orm import Session
from sqlalchemy import select, and_, or_

from backend.models.account import Account
from backend.models.challenge_rules import (
    ChallengeRuleVersion,
    RuleSourceReference,
    AccountChallengeProfile,
)
from backend.schemas.challenge_rules import (
    ChallengeRuleVersionCreate,
    ChallengeRuleVersionUpdate,
    ChallengeRuleVersionResponse,
    RuleSourceReferenceCreate,
    RuleSourceReferenceResponse,
    AccountChallengeProfileCreate,
    AccountChallengeProfileUpdate,
    AccountChallengeProfileResponse,
    AppliedRulesResponse,
    AvailableUpdatesResponse,
    AvailableUpdateItem,
    ApplicabilityEvaluationResult,
    VersionComparisonResponse,
    RuleParameterDiff,
    RulesCatalogResponse,
    ProviderCatalogItem,
    ProgramCatalogItem,
    PhaseCatalogItem,
    RestrictionDirection,
    ChangeSeverity,
    GrandfatheringPolicy,
    VerificationStatus,
    ApplicabilityStatus,
    RuleParamState,
    validate_parameter_dictionary,
)


class ChallengeRulesService:

    # ========================================================================
    # 1. Rules Registry Operations
    # ========================================================================

    @staticmethod
    def get_catalog(db: Session) -> RulesCatalogResponse:
        """Returns structured tree of providers, programs, phases and their version counts."""
        versions = db.query(ChallengeRuleVersion).order_by(
            ChallengeRuleVersion.provider_id,
            ChallengeRuleVersion.program_id,
            ChallengeRuleVersion.phase_id,
            ChallengeRuleVersion.revision_number.desc(),
        ).all()

        tree: Dict[str, Dict[str, Dict[str, List[ChallengeRuleVersion]]]] = {}
        for v in versions:
            p_dict = tree.setdefault(v.provider_id, {})
            prog_dict = p_dict.setdefault(v.program_id, {})
            phase_list = prog_dict.setdefault(v.phase_id, [])
            phase_list.append(v)

        provider_items = []
        for prov_id, progs in sorted(tree.items()):
            prog_items = []
            total_prov_versions = 0
            for prog_id, phases in sorted(progs.items()):
                phase_items = []
                for phase_id, v_list in sorted(phases.items()):
                    total_prov_versions += len(v_list)
                    latest_id = v_list[0].rule_version_id if v_list else None
                    phase_items.append(PhaseCatalogItem(
                        phase_id=phase_id,
                        latest_version_id=latest_id,
                        versions_count=len(v_list),
                    ))
                prog_items.append(ProgramCatalogItem(
                    program_id=prog_id,
                    phases=phase_items,
                ))
            provider_items.append(ProviderCatalogItem(
                provider_id=prov_id,
                programs=prog_items,
                total_versions=total_prov_versions,
            ))

        return RulesCatalogResponse(providers=provider_items)

    @staticmethod
    def list_versions(
        db: Session,
        provider_id: Optional[str] = None,
        program_id: Optional[str] = None,
        phase_id: Optional[str] = None,
        is_published: Optional[bool] = None,
    ) -> List[ChallengeRuleVersion]:
        """Lists rule versions with optional filtering."""
        query = db.query(ChallengeRuleVersion)
        if provider_id:
            query = query.filter(ChallengeRuleVersion.provider_id == provider_id.strip().lower())
        if program_id:
            query = query.filter(ChallengeRuleVersion.program_id == program_id.strip().lower())
        if phase_id:
            query = query.filter(ChallengeRuleVersion.phase_id == phase_id.strip().lower())
        if is_published is not None:
            query = query.filter(ChallengeRuleVersion.is_published == is_published)
        return query.order_by(
            ChallengeRuleVersion.provider_id,
            ChallengeRuleVersion.program_id,
            ChallengeRuleVersion.phase_id,
            ChallengeRuleVersion.revision_number.desc(),
        ).all()

    @staticmethod
    def get_version_by_id_or_slug(db: Session, identifier: Union[int, str]) -> Optional[ChallengeRuleVersion]:
        """Looks up a rule version by numeric ID or unique slug string."""
        if isinstance(identifier, int) or (isinstance(identifier, str) and identifier.isdigit()):
            rv = db.query(ChallengeRuleVersion).filter(ChallengeRuleVersion.id == int(identifier)).first()
            if rv:
                return rv
        return db.query(ChallengeRuleVersion).filter(ChallengeRuleVersion.rule_version_id == str(identifier)).first()

    @staticmethod
    def create_version(db: Session, data: ChallengeRuleVersionCreate) -> ChallengeRuleVersion:
        """Creates a draft rule version with validated 4-state parameters and optional sources."""
        provider = data.provider_id.strip().lower()
        program = data.program_id.strip().lower()
        phase = data.phase_id.strip().lower()

        # Generate rule_version_id slug if omitted
        slug = data.rule_version_id
        if not slug:
            year_month = data.effective_from.strftime("%Y.%m")
            slug = f"{provider}:{program}:{phase}@v{year_month}-r{data.revision_number}"

        existing = db.query(ChallengeRuleVersion).filter(ChallengeRuleVersion.rule_version_id == slug).first()
        if existing:
            raise ValueError(f"Rule version ID '{slug}' already exists. Revisions must have unique version identifiers.")

        rule_ver = ChallengeRuleVersion(
            rule_version_id=slug,
            provider_id=provider,
            program_id=program,
            phase_id=phase,
            revision_number=data.revision_number,
            effective_from=data.effective_from,
            effective_to=data.effective_to,
            grandfathering_policy=data.grandfathering_policy.value,
            verification_status=data.verification_status.value,
            is_published=False,  # Newly created versions start as draft
            parameters=data.parameters,
        )
        db.add(rule_ver)
        db.flush()

        # Attach sources if provided
        if data.sources:
            now_utc = datetime.now(timezone.utc)
            for src_data in data.sources:
                src = RuleSourceReference(
                    source_id=src_data.source_id,
                    rule_version_id=rule_ver.id,
                    parameter_key=src_data.parameter_key,
                    source_type=src_data.source_type.value,
                    source_url=src_data.source_url,
                    document_clause=src_data.document_clause,
                    captured_at=src_data.captured_at or now_utc,
                    verified_at=src_data.verified_at,
                    verified_by=src_data.verified_by,
                )
                db.add(src)

        db.commit()
        db.refresh(rule_ver)
        return rule_ver

    @staticmethod
    def update_version(db: Session, identifier: Union[int, str], data: ChallengeRuleVersionUpdate) -> ChallengeRuleVersion:
        """Updates a draft rule version. Throws error if version is published."""
        rule_ver = ChallengeRulesService.get_version_by_id_or_slug(db, identifier)
        if not rule_ver:
            raise ValueError(f"Rule version '{identifier}' not found.")

        if rule_ver.is_published:
            raise ValueError(
                f"Published rule version '{rule_ver.rule_version_id}' is immutable and cannot be modified. "
                "Create a new revision to change parameters or terms."
            )

        if data.effective_from is not None:
            rule_ver.effective_from = data.effective_from
        if data.effective_to is not None:
            rule_ver.effective_to = data.effective_to
        if data.grandfathering_policy is not None:
            rule_ver.grandfathering_policy = data.grandfathering_policy.value
        if data.verification_status is not None:
            rule_ver.verification_status = data.verification_status.value
        if data.parameters is not None:
            rule_ver.parameters = data.parameters

        db.commit()
        db.refresh(rule_ver)
        return rule_ver

    @staticmethod
    def publish_version(db: Session, identifier: Union[int, str]) -> ChallengeRuleVersion:
        """Publishes a verified draft rule version, making it permanently immutable."""
        rule_ver = ChallengeRulesService.get_version_by_id_or_slug(db, identifier)
        if not rule_ver:
            raise ValueError(f"Rule version '{identifier}' not found.")

        if rule_ver.is_published:
            return rule_ver  # Already published

        # Mark prior revision of same program/phase as superseded_by
        prior = db.query(ChallengeRuleVersion).filter(
            ChallengeRuleVersion.provider_id == rule_ver.provider_id,
            ChallengeRuleVersion.program_id == rule_ver.program_id,
            ChallengeRuleVersion.phase_id == rule_ver.phase_id,
            ChallengeRuleVersion.id != rule_ver.id,
            ChallengeRuleVersion.is_published == True,
            ChallengeRuleVersion.revision_number < rule_ver.revision_number,
        ).order_by(ChallengeRuleVersion.revision_number.desc()).first()

        if prior and not prior.superseded_by:
            prior.superseded_by = rule_ver.rule_version_id

        rule_ver.publish()
        # NOTE: Verification status is NOT automatically set to human_verified upon publication.
        # Publication marks the version as active/published and immutable.
        # Verification requires a separate explicit action or pre-verified status.
        db.commit()
        db.refresh(rule_ver)
        return rule_ver

    @staticmethod
    def verify_version(
        db: Session,
        identifier: Union[int, str],
        status: VerificationStatus,
        verified_by: str,
        notes: Optional[str] = None,
    ) -> ChallengeRuleVersion:
        """
        Explicitly updates verification status based on human or community review.
        If marking human_verified, validates that sources exist for the version.
        """
        rule_ver = ChallengeRulesService.get_version_by_id_or_slug(db, identifier)
        if not rule_ver:
            raise ValueError(f"Rule version '{identifier}' not found.")

        if status == VerificationStatus.HUMAN_VERIFIED:
            # Check if critical parameters exist without sources
            has_sources = len(rule_ver.sources) > 0
            if not has_sources:
                raise ValueError(
                    f"Cannot set verification status to 'human_verified' for '{rule_ver.rule_version_id}' "
                    "without at least one source citation documenting the official terms."
                )
            # Update verified_at / verified_by on attached sources
            now_utc = datetime.now(timezone.utc)
            for s in rule_ver.sources:
                if not s.verified_at:
                    s.verified_at = now_utc
                if not s.verified_by:
                    s.verified_by = verified_by

        rule_ver.verification_status = status.value
        db.commit()
        db.refresh(rule_ver)
        return rule_ver


    @staticmethod
    def get_version_history(db: Session, identifier: Union[int, str]) -> List[ChallengeRuleVersion]:
        """Returns the full chronological history of revisions for the same provider, program, and phase."""
        base_ver = ChallengeRulesService.get_version_by_id_or_slug(db, identifier)
        if not base_ver:
            raise ValueError(f"Rule version '{identifier}' not found.")

        return db.query(ChallengeRuleVersion).filter(
            ChallengeRuleVersion.provider_id == base_ver.provider_id,
            ChallengeRuleVersion.program_id == base_ver.program_id,
            ChallengeRuleVersion.phase_id == base_ver.phase_id,
        ).order_by(ChallengeRuleVersion.revision_number.asc()).all()

    @staticmethod
    def add_source_reference(db: Session, identifier: Union[int, str], src_data: RuleSourceReferenceCreate) -> RuleSourceReference:
        """Adds an official source reference / clause citation to a draft version."""
        rule_ver = ChallengeRulesService.get_version_by_id_or_slug(db, identifier)
        if not rule_ver:
            raise ValueError(f"Rule version '{identifier}' not found.")

        if rule_ver.is_published:
            raise ValueError(
                f"Cannot attach new sources to published immutable version '{rule_ver.rule_version_id}'. "
                "Attach sources to a new draft revision."
            )

        now_utc = datetime.now(timezone.utc)
        src = RuleSourceReference(
            source_id=src_data.source_id,
            rule_version_id=rule_ver.id,
            parameter_key=src_data.parameter_key,
            source_type=src_data.source_type.value,
            source_url=src_data.source_url,
            document_clause=src_data.document_clause,
            captured_at=src_data.captured_at or now_utc,
            verified_at=src_data.verified_at,
            verified_by=src_data.verified_by,
        )
        db.add(src)
        db.commit()
        db.refresh(src)
        return src

    # ========================================================================
    # 2. Applicability Engine
    # ========================================================================

    @staticmethod
    def evaluate_applicability(
        rule_ver: ChallengeRuleVersion,
        profile: Optional[AccountChallengeProfile] = None,
        account_date: Optional[date] = None,
        is_pinned: Optional[bool] = None,
    ) -> ApplicabilityEvaluationResult:
        """
        Determines applicability of a rule version to an account/profile based on:
        - provider / program / phase matching
        - purchase / activation date vs rule effective dates
        - grandfathering policy (strictly_grandfathered vs retroactive_mandatory vs unknown)
        - pinned status
        DOES NOT automatically mutate applied_rule_version_id.
        """
        acc_id = profile.account_id if profile else None
        pinned = profile.is_rule_pinned if profile else (is_pinned if is_pinned is not None else False)
        target_date = profile.purchase_date or profile.activation_date if profile else account_date

        # 1. Matching Provider, Program, Phase
        if profile:
            if (
                profile.provider_id != rule_ver.provider_id
                or profile.program_id != rule_ver.program_id
                or profile.phase_id != rule_ver.phase_id
            ):
                return ApplicabilityEvaluationResult(
                    account_id=acc_id,
                    rule_version_id=rule_ver.rule_version_id,
                    status="not_applicable",
                    reason=(
                        f"Program mismatch: account is {profile.provider_id}:{profile.program_id}:{profile.phase_id}, "
                        f"rule version is {rule_ver.provider_id}:{rule_ver.program_id}:{rule_ver.phase_id}."
                    ),
                    is_pinned_match=(profile.applied_rule_version_id == rule_ver.id),
                    grandfathering_applied=rule_ver.grandfathering_policy,
                    confidence="high",
                )

        # 2. Pinned rule exact match
        if profile and profile.applied_rule_version_id == rule_ver.id:
            return ApplicabilityEvaluationResult(
                account_id=acc_id,
                rule_version_id=rule_ver.rule_version_id,
                status="applicable",
                reason="Current explicitly applied rule version on account.",
                is_pinned_match=pinned,
                grandfathering_applied=rule_ver.grandfathering_policy,
                confidence="high",
            )

        # 2b. Unverified or Disputed version guard:
        # Publication != Verification. Unverified or disputed rules cannot be treated as confirmed applicable facts.
        if rule_ver.verification_status != VerificationStatus.HUMAN_VERIFIED.value:
            conf = "uncertain" if rule_ver.verification_status == VerificationStatus.DISPUTED.value else "low"
            return ApplicabilityEvaluationResult(
                account_id=acc_id,
                rule_version_id=rule_ver.rule_version_id,
                status="needs_verification",
                reason=(
                    f"Rule version verification status is '{rule_ver.verification_status}'. "
                    "Unverified or disputed terms require manual confirmation before treating as applicable rules."
                ),
                is_pinned_match=(profile.applied_rule_version_id == rule_ver.id) if profile else False,
                grandfathering_applied=rule_ver.grandfathering_policy,
                confidence=conf,
            )

        # 3. Dates & Grandfathering Policy Evaluation
        if target_date:
            # Check if version was already expired before purchase
            if rule_ver.effective_to and target_date > rule_ver.effective_to:
                return ApplicabilityEvaluationResult(
                    account_id=acc_id,
                    rule_version_id=rule_ver.rule_version_id,
                    status="not_applicable",
                    reason=f"Rule version expired on {rule_ver.effective_to}, prior to account date {target_date}.",
                    is_pinned_match=False,
                    grandfathering_applied=rule_ver.grandfathering_policy,
                    confidence="high",
                )

            # Check if version was actively in effect on purchase date
            if rule_ver.effective_from <= target_date:
                if not rule_ver.effective_to or target_date <= rule_ver.effective_to:
                    return ApplicabilityEvaluationResult(
                        account_id=acc_id,
                        rule_version_id=rule_ver.rule_version_id,
                        status="applicable",
                        reason=f"Rule version was active on account date {target_date}.",
                        is_pinned_match=False,
                        grandfathering_applied=rule_ver.grandfathering_policy,
                        confidence="high",
                    )

            # Rule version effective_from is AFTER account date (introduced later)
            if rule_ver.effective_from > target_date:
                policy = rule_ver.grandfathering_policy
                if policy == GrandfatheringPolicy.STRICTLY_GRANDFATHERED.value:
                    return ApplicabilityEvaluationResult(
                        account_id=acc_id,
                        rule_version_id=rule_ver.rule_version_id,
                        status="not_applicable",
                        reason=(
                            f"Account purchased on {target_date} prior to rule effective date {rule_ver.effective_from}. "
                            "Strict grandfathering policy preserves historical terms."
                        ),
                        is_pinned_match=False,
                        grandfathering_applied=policy,
                        confidence="high",
                    )
                elif policy == GrandfatheringPolicy.RETROACTIVE_MANDATORY.value:
                    return ApplicabilityEvaluationResult(
                        account_id=acc_id,
                        rule_version_id=rule_ver.rule_version_id,
                        status="applicable",
                        reason=f"Rule version applies retroactively to existing accounts per mandatory policy.",
                        is_pinned_match=False,
                        grandfathering_applied=policy,
                        confidence="high",
                    )
                elif policy == GrandfatheringPolicy.RETROACTIVE_BENEFICIAL.value:
                    return ApplicabilityEvaluationResult(
                        account_id=acc_id,
                        rule_version_id=rule_ver.rule_version_id,
                        status="needs_verification",
                        reason="Rule changes apply retroactively only if beneficial. Verification required.",
                        is_pinned_match=False,
                        grandfathering_applied=policy,
                        confidence="medium",
                    )
                else:  # unknown_policy or unspecified
                    return ApplicabilityEvaluationResult(
                        account_id=acc_id,
                        rule_version_id=rule_ver.rule_version_id,
                        status="needs_verification",
                        reason=(
                            f"Rule introduced on {rule_ver.effective_from} after account date {target_date}, "
                            "but grandfathering policy is unknown or unspecified. Manual verification required."
                        ),
                        is_pinned_match=False,
                        grandfathering_applied=policy,
                        confidence="low",
                    )

        # 4. If no purchase/activation date is known
        if not rule_ver.is_published:
            return ApplicabilityEvaluationResult(
                account_id=acc_id,
                rule_version_id=rule_ver.rule_version_id,
                status="needs_verification",
                reason="Rule version is an unpublished draft. Verification required.",
                is_pinned_match=False,
                grandfathering_applied=rule_ver.grandfathering_policy,
                confidence="low",
            )

        return ApplicabilityEvaluationResult(
            account_id=acc_id,
            rule_version_id=rule_ver.rule_version_id,
            status="applicable",
            reason="Matches provider/program/phase; no account date provided to restrict historical application.",
            is_pinned_match=False,
            grandfathering_applied=rule_ver.grandfathering_policy,
            confidence="medium",
        )

    # ========================================================================
    # 3. Version Comparison Engine (Diff Engine)
    # ========================================================================

    @staticmethod
    def classify_parameter_restriction(key: str, old_v: Optional[dict], new_v: Optional[dict]) -> Tuple[RestrictionDirection, str]:
        """
        Classifies whether a parameter modification is more restrictive, less restrictive, neutral, or uncertain.
        """
        if not old_v and new_v:
            # Introducing a new restriction
            if new_v.get("state") in (RuleParamState.KNOWN.value, "known"):
                if key in ("ea_allowed", "weekend_holding", "news_trading_holding", "overnight_holding"):
                    if new_v.get("boolean_value") is False:
                        return RestrictionDirection.MORE_RESTRICTIVE, "New prohibition introduced."
                    return RestrictionDirection.LESS_RESTRICTIVE, "New permission granted."
                return RestrictionDirection.MORE_RESTRICTIVE, "New constraint introduced."
            return RestrictionDirection.NEUTRAL, "New non-restricting parameter added."

        if old_v and not new_v:
            return RestrictionDirection.LESS_RESTRICTIVE, "Constraint removed."

        old_state = old_v.get("state")
        new_state = new_v.get("state")

        # State transitions
        if old_state == "unlimited" and new_state == "known":
            return RestrictionDirection.MORE_RESTRICTIVE, "Unlimited parameter restricted to finite limit."
        if old_state == "known" and new_state == "unlimited":
            return RestrictionDirection.LESS_RESTRICTIVE, "Finite constraint removed (now unlimited)."
        if old_state in ("unknown", "not_applicable") or new_state in ("unknown", "not_applicable"):
            if old_state != new_state:
                return RestrictionDirection.UNCERTAIN, f"State transitioned from {old_state} to {new_state}."

        old_num = old_v.get("numeric_value")
        new_num = new_v.get("numeric_value")

        if old_num is not None and new_num is not None:
            if old_num == new_num:
                return RestrictionDirection.NEUTRAL, "Numeric value unchanged."

            # Profit target: Higher target = harder / more restrictive
            if "profit_target" in key:
                if new_num > old_num:
                    return RestrictionDirection.MORE_RESTRICTIVE, f"Profit target increased from {old_num} to {new_num}."
                return RestrictionDirection.LESS_RESTRICTIVE, f"Profit target decreased from {old_num} to {new_num}."

            # Loss / Drawdown limits: Lower limit percentage = tighter / more restrictive!
            if any(term in key for term in ("loss_limit", "max_loss", "daily_loss")):
                if new_num < old_num:
                    return RestrictionDirection.MORE_RESTRICTIVE, f"Loss limit tightened from {old_num} to {new_num}."
                return RestrictionDirection.LESS_RESTRICTIVE, f"Loss limit loosened from {old_num} to {new_num}."

            # Max trading days: Fewer days = tighter / more restrictive
            if key == "max_trading_days":
                if new_num < old_num:
                    return RestrictionDirection.MORE_RESTRICTIVE, f"Max trading days reduced from {old_num} to {new_num}."
                return RestrictionDirection.LESS_RESTRICTIVE, f"Max trading days extended from {old_num} to {new_num}."

            # Min trading days: More days = tighter / more restrictive
            if key == "min_trading_days":
                if new_num > old_num:
                    return RestrictionDirection.MORE_RESTRICTIVE, f"Min trading days increased from {old_num} to {new_num}."
                return RestrictionDirection.LESS_RESTRICTIVE, f"Min trading days decreased from {old_num} to {new_num}."

            # Max leverage: Lower leverage = more restrictive
            if key == "max_leverage":
                if new_num < old_num:
                    return RestrictionDirection.MORE_RESTRICTIVE, f"Max leverage decreased from {old_num} to {new_num}."
                return RestrictionDirection.LESS_RESTRICTIVE, f"Max leverage increased from {old_num} to {new_num}."

        # Booleans
        old_bool = old_v.get("boolean_value")
        new_bool = new_v.get("boolean_value")
        if old_bool is not None and new_bool is not None and old_bool != new_bool:
            # Permission fields: True -> False is more restrictive
            if any(term in key for term in ("holding", "allowed", "trading")):
                if old_bool is True and new_bool is False:
                    return RestrictionDirection.MORE_RESTRICTIVE, f"{key} changed from allowed to forbidden."
                return RestrictionDirection.LESS_RESTRICTIVE, f"{key} changed from forbidden to allowed."

        # Text values (e.g. drawdown calculation type)
        old_txt = old_v.get("text_value")
        new_txt = new_v.get("text_value")
        if key == "drawdown_calc_type" and old_txt != new_txt:
            if "trailing" in str(new_txt).lower() and "balance" in str(old_txt).lower():
                return RestrictionDirection.MORE_RESTRICTIVE, "Drawdown calculation changed from static balance to trailing."
            if "balance" in str(new_txt).lower() and "trailing" in str(old_txt).lower():
                return RestrictionDirection.LESS_RESTRICTIVE, "Drawdown calculation changed from trailing to static balance."

        return RestrictionDirection.UNCERTAIN, "Parameter modified with non-standard classification."

    @staticmethod
    def classify_parameter_severity(key: str) -> ChangeSeverity:
        """Determines rule change severity."""
        if any(term in key for term in ("daily_loss", "max_loss", "drawdown_calc_type")):
            return ChangeSeverity.CRITICAL
        if any(term in key for term in ("profit_target", "max_trading_days", "weekend_holding", "news_trading_holding", "consistency_rule")):
            return ChangeSeverity.MAJOR
        if any(term in key for term in ("min_trading_days", "inactivity_days_limit", "max_leverage", "ea_allowed")):
            return ChangeSeverity.MINOR
        return ChangeSeverity.INFORMATIONAL

    @staticmethod
    def compare_versions(
        db: Session,
        from_ver: ChallengeRuleVersion,
        to_ver: ChallengeRuleVersion,
        allow_cross_program: bool = False,
        cross_program_reason: Optional[str] = None,
    ) -> VersionComparisonResponse:
        """Computes a structured diff between two rule versions with scope and verification awareness."""
        # 1. Program & Scope Validation
        is_cross = (
            from_ver.provider_id != to_ver.provider_id
            or from_ver.program_id != to_ver.program_id
            or from_ver.phase_id != to_ver.phase_id
        )
        if is_cross:
            if not allow_cross_program:
                raise ValueError(
                    f"Incompatible program scope comparison: '{from_ver.rule_version_id}' "
                    f"({from_ver.provider_id}:{from_ver.program_id}:{from_ver.phase_id}) vs "
                    f"'{to_ver.rule_version_id}' ({to_ver.provider_id}:{to_ver.program_id}:{to_ver.phase_id}). "
                    "Cross-program comparisons are restricted without explicit 'allow_cross_program=True' and a documented 'cross_program_reason'."
                )
            if not cross_program_reason or len(cross_program_reason.strip()) < 5:
                raise ValueError(
                    "Cross-program comparison requires an explicit explanation in 'cross_program_reason' (at least 5 characters)."
                )

        from_params: Dict[str, dict] = from_ver.parameters or {}
        to_params: Dict[str, dict] = to_ver.parameters or {}

        # Pre-fetch sources mapped by parameter_key
        from_sources_map: Dict[str, list] = {}
        for s in from_ver.sources:
            k = s.parameter_key or "_general"
            from_sources_map.setdefault(k, []).append({
                "source_id": s.source_id, "url": s.source_url, "clause": s.document_clause
            })

        to_sources_map: Dict[str, list] = {}
        for s in to_ver.sources:
            k = s.parameter_key or "_general"
            to_sources_map.setdefault(k, []).append({
                "source_id": s.source_id, "url": s.source_url, "clause": s.document_clause
            })

        all_keys = sorted(set(from_params.keys()) | set(to_params.keys()))
        differences: List[RuleParameterDiff] = []

        has_more_restrictive = False
        has_less_restrictive = False
        severities = []

        is_to_unverified = to_ver.verification_status != VerificationStatus.HUMAN_VERIFIED.value

        for key in all_keys:
            old_val = from_params.get(key)
            new_val = to_params.get(key)

            if old_val == new_val:
                continue

            if old_val is None:
                change_type = "added"
            elif new_val is None:
                change_type = "removed"
            else:
                change_type = "modified"

            direction, desc = ChallengeRulesService.classify_parameter_restriction(key, old_val, new_val)
            severity = ChallengeRulesService.classify_parameter_severity(key)
            severities.append(severity)

            if is_to_unverified:
                desc = f"[{to_ver.verification_status.upper()}] {desc}"

            if direction == RestrictionDirection.MORE_RESTRICTIVE:
                has_more_restrictive = True
            elif direction == RestrictionDirection.LESS_RESTRICTIVE:
                has_less_restrictive = True

            diff_item = RuleParameterDiff(
                parameter_key=key,
                old_value=old_val,
                new_value=new_val,
                change_type=change_type,
                restriction_direction=direction,
                severity=severity,
                description=desc,
                old_sources=from_sources_map.get(key, []) + from_sources_map.get("_general", []),
                new_sources=to_sources_map.get(key, []) + to_sources_map.get("_general", []),
            )
            differences.append(diff_item)

        # Overall direction
        if has_more_restrictive and not has_less_restrictive:
            overall_direction = RestrictionDirection.MORE_RESTRICTIVE
        elif has_less_restrictive and not has_more_restrictive:
            overall_direction = RestrictionDirection.LESS_RESTRICTIVE
        elif has_more_restrictive and has_less_restrictive:
            overall_direction = RestrictionDirection.UNCERTAIN
        else:
            overall_direction = RestrictionDirection.NEUTRAL

        # Highest severity
        highest_sev = ChangeSeverity.INFORMATIONAL
        for sev_level in (ChangeSeverity.CRITICAL, ChangeSeverity.MAJOR, ChangeSeverity.MINOR):
            if sev_level in severities:
                highest_sev = sev_level
                break

        # Confidence calculation
        confidence = "high"
        if is_to_unverified:
            confidence = "uncertain" if to_ver.verification_status == VerificationStatus.DISPUTED.value else "low"
        elif to_ver.grandfathering_policy == GrandfatheringPolicy.UNKNOWN_POLICY.value:
            confidence = "uncertain"
        if is_cross:
            confidence = "low"

        summary = f"{len(differences)} parameter(s) modified between {from_ver.rule_version_id} and {to_ver.rule_version_id}."
        if is_cross:
            summary = f"[CROSS-PROGRAM COMPARISON: {cross_program_reason}] {summary}"

        return VersionComparisonResponse(
            from_rule_version_id=from_ver.rule_version_id,
            to_rule_version_id=to_ver.rule_version_id,
            provider_id=to_ver.provider_id,
            program_id=to_ver.program_id,
            phase_id=to_ver.phase_id,
            differences=differences,
            overall_direction=overall_direction,
            highest_severity=highest_sev,
            applicability_confidence=confidence,
            summary=summary,
            is_cross_program=is_cross,
            cross_program_reason=cross_program_reason,
        )


    # ========================================================================
    # 4. Account Challenge Profile Operations
    # ========================================================================

    @staticmethod
    def get_profile_by_account_id(db: Session, account_id: int) -> Optional[AccountChallengeProfile]:
        """Retrieves challenge profile for account."""
        return db.query(AccountChallengeProfile).filter(AccountChallengeProfile.account_id == account_id).first()

    @staticmethod
    def create_profile(db: Session, data: AccountChallengeProfileCreate) -> AccountChallengeProfile:
        """Creates 1:1 challenge profile for account."""
        acc = db.query(Account).filter(Account.id == data.account_id).first()
        if not acc:
            raise ValueError(f"Account with ID {data.account_id} does not exist.")

        existing = ChallengeRulesService.get_profile_by_account_id(db, data.account_id)
        if existing:
            raise ValueError(f"Account with ID {data.account_id} already has a Challenge Profile.")

        # Check applied rule version if provided
        if data.applied_rule_version_id:
            rule_ver = db.query(ChallengeRuleVersion).filter(ChallengeRuleVersion.id == data.applied_rule_version_id).first()
            if not rule_ver:
                raise ValueError(f"Rule version with ID {data.applied_rule_version_id} does not exist.")

        profile = AccountChallengeProfile(
            account_id=data.account_id,
            provider_id=data.provider_id.strip().lower(),
            program_id=data.program_id.strip().lower(),
            phase_id=data.phase_id.strip().lower(),
            applied_rule_version_id=data.applied_rule_version_id,
            account_size=data.account_size,
            purchase_date=data.purchase_date,
            activation_date=data.activation_date,
            applicability_status=data.applicability_status.value,
            is_rule_pinned=data.is_rule_pinned,
            custom_overrides=data.custom_overrides,
            notes=data.notes,
        )
        db.add(profile)
        db.commit()
        db.refresh(profile)
        return profile

    @staticmethod
    def update_profile(db: Session, account_id: int, data: AccountChallengeProfileUpdate) -> AccountChallengeProfile:
        """Updates challenge profile. Preserves existing custom overrides if omitted."""
        profile = ChallengeRulesService.get_profile_by_account_id(db, account_id)
        if not profile:
            raise ValueError(f"Challenge profile for account {account_id} not found.")

        if data.provider_id is not None:
            profile.provider_id = data.provider_id.strip().lower()
        if data.program_id is not None:
            profile.program_id = data.program_id.strip().lower()
        if data.phase_id is not None:
            profile.phase_id = data.phase_id.strip().lower()
        if data.account_size is not None:
            profile.account_size = data.account_size
        if data.purchase_date is not None:
            profile.purchase_date = data.purchase_date
        if data.activation_date is not None:
            profile.activation_date = data.activation_date
        if data.applicability_status is not None:
            profile.applicability_status = data.applicability_status.value
        if data.is_rule_pinned is not None:
            profile.is_rule_pinned = data.is_rule_pinned
        if data.custom_overrides is not None:
            profile.custom_overrides = data.custom_overrides
        if data.notes is not None:
            profile.notes = data.notes

        db.commit()
        db.refresh(profile)
        return profile

    @staticmethod
    def select_rule_version(
        db: Session,
        account_id: int,
        version_identifier: Union[int, str],
        pin: Optional[bool] = None,
        override_pin: bool = False,
        notes: Optional[str] = None,
    ) -> AccountChallengeProfile:
        """
        Switches applied rule version on account.
        Preserves custom_overrides unconditionally.
        Enforces pinned rule protection (requires override_pin=True).
        Appends decision audit trail to profile notes.
        """
        profile = ChallengeRulesService.get_profile_by_account_id(db, account_id)
        if not profile:
            raise ValueError(f"Challenge profile for account {account_id} not found.")

        rule_ver = ChallengeRulesService.get_version_by_id_or_slug(db, version_identifier)
        if not rule_ver:
            raise ValueError(f"Rule version '{version_identifier}' does not exist.")

        # Validate program compatibility
        if (
            rule_ver.provider_id != profile.provider_id
            or rule_ver.program_id != profile.program_id
            or rule_ver.phase_id != profile.phase_id
        ):
            raise ValueError(
                f"Rule version '{rule_ver.rule_version_id}' ({rule_ver.provider_id}:{rule_ver.program_id}:{rule_ver.phase_id}) "
                f"does not match account profile ({profile.provider_id}:{profile.program_id}:{profile.phase_id})."
            )

        # Pinned Rule Protection:
        if profile.is_rule_pinned and profile.applied_rule_version_id != rule_ver.id:
            if not override_pin:
                curr_slug = (
                    profile.applied_rule_version.rule_version_id
                    if profile.applied_rule_version
                    else str(profile.applied_rule_version_id)
                )
                raise ValueError(
                    f"Rules are currently pinned to '{curr_slug}' on this account. "
                    "Changing the rule version on a pinned account requires explicit user confirmation ('override_pin=True')."
                )

        # Record decision audit in notes
        old_slug = profile.applied_rule_version.rule_version_id if profile.applied_rule_version else "None"
        now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
        audit_entry = f"[{now_str}] Rule version switched from '{old_slug}' to '{rule_ver.rule_version_id}'"
        if profile.is_rule_pinned and override_pin:
            audit_entry += " (explicit pin override confirmed)"
        if notes:
            audit_entry += f": {notes.strip()}"
        profile.notes = f"{profile.notes}\n{audit_entry}".strip() if profile.notes else audit_entry

        # Set applied version
        profile.applied_rule_version_id = rule_ver.id
        if pin is not None:
            profile.is_rule_pinned = pin

        # Evaluate applicability status
        eval_result = ChallengeRulesService.evaluate_applicability(rule_ver, profile)
        if eval_result.status == "applicable":
            profile.applicability_status = ApplicabilityStatus.ACTIVE_CONFIRMED.value
        else:
            profile.applicability_status = ApplicabilityStatus.NEEDS_VERIFICATION.value

        # Custom overrides remain strictly untouched
        db.commit()
        db.refresh(profile)
        return profile


    @staticmethod
    def toggle_pin(db: Session, account_id: int, is_pinned: bool) -> AccountChallengeProfile:
        """Pins or unpins applied rule version on account."""
        profile = ChallengeRulesService.get_profile_by_account_id(db, account_id)
        if not profile:
            raise ValueError(f"Challenge profile for account {account_id} not found.")

        profile.is_rule_pinned = is_pinned
        db.commit()
        db.refresh(profile)
        return profile

    @staticmethod
    def get_applied_rules(db: Session, account_id: int) -> AppliedRulesResponse:
        """
        Returns merged effective rules for an account:
        Base rules from applied rule version + custom overrides overlaid on top.
        """
        profile = ChallengeRulesService.get_profile_by_account_id(db, account_id)
        if not profile:
            raise ValueError(f"Challenge profile for account {account_id} not found.")

        base_params: Dict[str, Any] = {}
        slug = None
        if profile.applied_rule_version:
            base_params = dict(profile.applied_rule_version.parameters or {})
            slug = profile.applied_rule_version.rule_version_id

        # Overlay custom overrides
        overrides = dict(profile.custom_overrides or {})
        overridden_keys = list(overrides.keys())

        effective_params = dict(base_params)
        for k, v in overrides.items():
            effective_params[k] = v

        return AppliedRulesResponse(
            account_id=account_id,
            applied_rule_version_id=profile.applied_rule_version_id,
            applied_rule_version_slug=slug,
            is_rule_pinned=profile.is_rule_pinned,
            effective_parameters=effective_params,
            overridden_keys=overridden_keys,
            applicability_status=profile.applicability_status,
        )

    @staticmethod
    def get_available_updates(db: Session, account_id: int) -> AvailableUpdatesResponse:
        """
        Discovers candidate updates for an account's challenge profile:
        Evaluates applicability and computes structured diff against currently applied version.
        """
        profile = ChallengeRulesService.get_profile_by_account_id(db, account_id)
        if not profile:
            raise ValueError(f"Challenge profile for account {account_id} not found.")

        current_ver = profile.applied_rule_version
        current_slug = current_ver.rule_version_id if current_ver else None

        # Find all available rule versions for the same provider, program, phase
        candidates = db.query(ChallengeRuleVersion).filter(
            ChallengeRuleVersion.provider_id == profile.provider_id,
            ChallengeRuleVersion.program_id == profile.program_id,
            ChallengeRuleVersion.phase_id == profile.phase_id,
        ).order_by(ChallengeRuleVersion.revision_number.desc()).all()

        update_items: List[AvailableUpdateItem] = []
        for cand in candidates:
            applicability = ChallengeRulesService.evaluate_applicability(cand, profile)
            diff_summary = None
            if current_ver and current_ver.id != cand.id:
                diff_summary = ChallengeRulesService.compare_versions(db, current_ver, cand)

            update_items.append(AvailableUpdateItem(
                rule_version_id=cand.rule_version_id,
                revision_number=cand.revision_number,
                effective_from=cand.effective_from,
                effective_to=cand.effective_to,
                is_published=cand.is_published,
                applicability=applicability,
                comparison_summary=diff_summary,
            ))

        return AvailableUpdatesResponse(
            account_id=account_id,
            current_rule_version_id=current_slug,
            is_rule_pinned=profile.is_rule_pinned,
            updates=update_items,
        )

    @staticmethod
    def confirm_applicability(db: Session, account_id: int, notes: Optional[str] = None) -> AccountChallengeProfile:
        """Manually confirms applicability of currently applied rule version."""
        profile = ChallengeRulesService.get_profile_by_account_id(db, account_id)
        if not profile:
            raise ValueError(f"Challenge profile for account {account_id} not found.")

        profile.applicability_status = ApplicabilityStatus.ACTIVE_CONFIRMED.value
        if notes:
            now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
            audit_entry = f"[{now_str}] Applicability manually confirmed: {notes}"
            profile.notes = f"{profile.notes}\n{audit_entry}".strip() if profile.notes else audit_entry

        db.commit()
        db.refresh(profile)
        return profile
