export type RuleParamState = 'known' | 'unlimited' | 'unknown' | 'not_applicable';

export interface RuleParameterValue {
  state: RuleParamState;
  numeric_value?: number;
  text_value?: string;
  boolean_value?: boolean;
}

export type GrandfatheringPolicy =
  | 'strictly_grandfathered'
  | 'retroactive_mandatory'
  | 'retroactive_beneficial'
  | 'unknown_policy';

export type VerificationStatus = 'human_verified' | 'draft_unverified' | 'disputed';

export type ApplicabilityStatus = 'active_confirmed' | 'needs_verification' | 'overridden';

export type SourceType =
  | 'official_contract'
  | 'official_faq'
  | 'official_announcement'
  | 'community_report';

export type RestrictionDirection = 'more_restrictive' | 'less_restrictive' | 'neutral' | 'uncertain';

export type ChangeSeverity = 'critical' | 'major' | 'minor' | 'informational';

export interface RuleSourceReference {
  id: number;
  source_id: string;
  rule_version_id: number;
  parameter_key?: string;
  source_type: string;
  source_url: string;
  document_clause?: string;
  captured_at: string;
  verified_at?: string;
  verified_by?: string;
  created_at: string;
}

export interface ChallengeRuleVersion {
  id: number;
  rule_version_id: string;
  provider_id: string;
  program_id: string;
  phase_id: string;
  revision_number: number;
  effective_from: string;
  effective_to?: string;
  grandfathering_policy: string;
  verification_status: string;
  is_published: boolean;
  published_at?: string;
  superseded_by?: string;
  parameters: Record<string, RuleParameterValue>;
  created_at: string;
  updated_at: string;
  sources: RuleSourceReference[];
}

export interface PhaseCatalogItem {
  phase_id: string;
  latest_version_id?: string;
  versions_count: number;
}

export interface ProgramCatalogItem {
  program_id: string;
  phases: PhaseCatalogItem[];
}

export interface ProviderCatalogItem {
  provider_id: string;
  total_versions: number;
  programs: ProgramCatalogItem[];
}

export interface RulesCatalogResponse {
  providers: ProviderCatalogItem[];
}

export interface AccountChallengeProfile {
  id: number;
  account_id: number;
  account_name?: string;
  provider_id: string;
  program_id: string;
  phase_id: string;
  applied_rule_version_id?: number;
  applied_rule_version_slug?: string;
  account_size: number;
  purchase_date?: string;
  activation_date?: string;
  applicability_status: string;
  is_rule_pinned: boolean;
  custom_overrides?: Record<string, RuleParameterValue>;
  notes?: string;
  created_at: string;
  updated_at: string;
}

export interface AppliedRulesResponse {
  account_id: number;
  applied_rule_version_id?: number;
  applied_rule_version_slug?: string;
  is_rule_pinned: boolean;
  effective_parameters: Record<string, RuleParameterValue>;
  overridden_keys: string[];
  applicability_status: string;
}

export interface RuleParameterDiff {
  parameter_key: string;
  old_value?: RuleParameterValue;
  new_value?: RuleParameterValue;
  change_type: string;
  restriction_direction: RestrictionDirection;
  severity: ChangeSeverity;
  description: string;
  old_sources: any[];
  new_sources: any[];
}

export interface VersionComparisonResponse {
  from_rule_version_id: string;
  to_rule_version_id: string;
  provider_id: string;
  program_id: string;
  phase_id: string;
  differences: RuleParameterDiff[];
  overall_direction: RestrictionDirection;
  highest_severity: ChangeSeverity;
  applicability_confidence: string;
  summary: string;
  is_cross_program?: boolean;
  cross_program_reason?: string;
}

export interface ApplicabilityEvaluationResult {
  account_id?: number;
  rule_version_id: string;
  status: 'applicable' | 'not_applicable' | 'needs_verification';
  reason: string;
  is_pinned_match: boolean;
  grandfathering_applied: string;
  confidence: string;
  details?: Record<string, any>;
}

export interface AvailableUpdateItem {
  rule_version_id: string;
  revision_number: number;
  effective_from: string;
  effective_to?: string;
  is_published: boolean;
  applicability: ApplicabilityEvaluationResult;
  comparison_summary?: VersionComparisonResponse;
}

export interface AvailableUpdatesResponse {
  account_id: number;
  current_rule_version_id?: string;
  is_rule_pinned: boolean;
  updates: AvailableUpdateItem[];
}

// ============================================================================
// Official Rules Discovery Types
// ============================================================================

export type RuleDiscoveryStatus =
  | 'VERIFIED'
  | 'CONFLICT'
  | 'UNVERIFIED'
  | 'SOURCE_UNAVAILABLE'
  | 'NOT_FOUND';

export type RuleSourceOrigin =
  | 'LIVE_OFFICIAL_DOC'
  | 'CURATED_REGISTRY'
  | 'HISTORICAL_ARCHIVE'
  | 'USER_SUBMITTED';

export type SourceVerificationState =
  | 'LIVE_CONFIRMED'
  | 'SOURCE_UNAVAILABLE'
  | 'CACHED_UNCONFIRMED'
  | 'MISMATCH_DETECTED';

export interface DiscoveredParameterItem {
  parameter_key: string;
  parameter_name: string;
  current_value?: Record<string, any> | null;
  discovered_value?: Record<string, any> | null;
  status: RuleDiscoveryStatus;
  source_origin?: RuleSourceOrigin;
  source_verification_state?: SourceVerificationState;
  is_live_verified?: boolean;
  source_url?: string | null;
  source_title?: string | null;
  document_clause?: string | null;
  proof_quote?: string | null;
  verified_date?: string | null;
  last_retrieved_at?: string | null;
  effective_date?: string | null;
  confidence: string;
  notes?: string | null;
  difference_description?: string | null;
}

export interface DiscoveredRuleEdition {
  edition_id: string;
  edition_name: string;
  is_current: boolean;
  effective_from?: string | null;
  effective_to?: string | null;
  provider_id: string;
  program_id: string;
  phase_id: string;
  parameters: DiscoveredParameterItem[];
  overall_status: RuleDiscoveryStatus;
  source_origin?: RuleSourceOrigin;
  source_verification_state?: SourceVerificationState;
  is_live_verified?: boolean;
  last_retrieved_at?: string | null;
  verification_notes?: string | null;
  summary: string;
  sources_count: number;
  conflicts_count: number;
}

export interface RuleDiscoveryRequest {
  provider_id: string;
  program_id: string;
  phase_id: string;
  account_id?: number | null;
  account_size?: number | null;
  purchase_date?: string | null;
  activation_date?: string | null;
  custom_source_url?: string | null;
  force_live_verification?: boolean;
}

export interface RuleDiscoveryResponse {
  provider_id: string;
  program_id: string;
  phase_id: string;
  discovered_at: string;
  search_query_used: string;
  source_domains_queried: string[];
  live_probe_attempted?: boolean;
  live_probe_successful?: boolean;
  live_probe_status?: string;
  editions: DiscoveredRuleEdition[];
  selected_edition_id?: string | null;
  warning_messages: string[];
  error_message?: string | null;
  execution_time_ms: number;
}

export interface ApplyDiscoveredRulesRequest {
  edition_id: string;
  selected_parameter_keys?: string[] | null;
  resolve_conflicts?: boolean;
  notes?: string | null;
}

export interface ApplyDiscoveredRulesResponse {
  success: boolean;
  account_id: number;
  applied_parameters_count: number;
  updated_overrides: Record<string, any>;
  audit_note: string;
}

