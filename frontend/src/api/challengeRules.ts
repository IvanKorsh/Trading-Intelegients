import { request } from './client';
import type {
  RulesCatalogResponse,
  ChallengeRuleVersion,
  AccountChallengeProfile,
  AppliedRulesResponse,
  AvailableUpdatesResponse,
  VersionComparisonResponse,
  ApplicabilityEvaluationResult,
  RuleDiscoveryRequest,
  RuleDiscoveryResponse,
  ApplyDiscoveredRulesRequest,
  ApplyDiscoveredRulesResponse,
} from '../types/challengeRules';

export async function fetchRulesCatalog(): Promise<RulesCatalogResponse> {
  return request<RulesCatalogResponse>('/api/v1/challenge-rules/catalog');
}

export async function fetchRuleVersions(params?: {
  provider_id?: string;
  program_id?: string;
  phase_id?: string;
  is_published?: boolean;
}): Promise<ChallengeRuleVersion[]> {
  const q = new URLSearchParams();
  if (params?.provider_id) q.set('provider_id', params.provider_id);
  if (params?.program_id) q.set('program_id', params.program_id);
  if (params?.phase_id) q.set('phase_id', params.phase_id);
  if (params?.is_published !== undefined) q.set('is_published', String(params.is_published));
  const qs = q.toString() ? `?${q.toString()}` : '';
  return request<ChallengeRuleVersion[]>(`/api/v1/challenge-rules/versions${qs}`);
}

export async function fetchRuleVersion(identifier: string | number): Promise<ChallengeRuleVersion> {
  return request<ChallengeRuleVersion>(`/api/v1/challenge-rules/versions/${identifier}`);
}

export async function compareRuleVersions(
  fromVersion: string,
  toVersion: string,
  allowCrossProgram = false,
  crossProgramReason?: string
): Promise<VersionComparisonResponse> {
  const q = new URLSearchParams({
    from_version: fromVersion,
    to_version: toVersion,
  });
  if (allowCrossProgram) {
    q.set('allow_cross_program', 'true');
    if (crossProgramReason) q.set('cross_program_reason', crossProgramReason);
  }
  return request<VersionComparisonResponse>(`/api/v1/challenge-rules/compare?${q.toString()}`);
}

export async function evaluateRuleApplicability(params: {
  version_id: string;
  account_id?: number;
  target_date?: string;
}): Promise<ApplicabilityEvaluationResult> {
  const q = new URLSearchParams({ version_id: params.version_id });
  if (params.account_id) q.set('account_id', String(params.account_id));
  if (params.target_date) q.set('target_date', params.target_date);
  return request<ApplicabilityEvaluationResult>(`/api/v1/challenge-rules/evaluate?${q.toString()}`);
}

// ============================================================================
// Account Challenge Profile API
// ============================================================================

export async function fetchAccountChallengeProfile(
  accountId: number
): Promise<AccountChallengeProfile | null> {
  try {
    return await request<AccountChallengeProfile>(`/api/v1/accounts/${accountId}/challenge-profile`);
  } catch (err: any) {
    if (err?.status === 404) return null;
    throw err;
  }
}

export async function createAccountChallengeProfile(
  accountId: number,
  data: {
    account_id: number;
    provider_id: string;
    program_id: string;
    phase_id: string;
    account_size: number;
    applied_rule_version_id?: number | null;
    purchase_date?: string | null;
    activation_date?: string | null;
    applicability_status?: string;
    is_rule_pinned?: boolean;
    custom_overrides?: Record<string, any> | null;
    notes?: string | null;
  }
): Promise<AccountChallengeProfile> {
  return request<AccountChallengeProfile>(`/api/v1/accounts/${accountId}/challenge-profile`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateAccountChallengeProfile(
  accountId: number,
  data: {
    provider_id?: string;
    program_id?: string;
    phase_id?: string;
    account_size?: number;
    purchase_date?: string | null;
    activation_date?: string | null;
    applicability_status?: string;
    is_rule_pinned?: boolean;
    custom_overrides?: Record<string, any> | null;
    notes?: string | null;
  }
): Promise<AccountChallengeProfile> {
  return request<AccountChallengeProfile>(`/api/v1/accounts/${accountId}/challenge-profile`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function selectRuleVersion(
  accountId: number,
  data: {
    rule_version_id: number | string;
    is_rule_pinned?: boolean;
    override_pin?: boolean;
    notes?: string;
  }
): Promise<AccountChallengeProfile> {
  return request<AccountChallengeProfile>(
    `/api/v1/accounts/${accountId}/challenge-profile/select-version`,
    {
      method: 'POST',
      body: JSON.stringify(data),
    }
  );
}

export async function toggleProfilePin(
  accountId: number,
  isPinned: boolean
): Promise<AccountChallengeProfile> {
  return request<AccountChallengeProfile>(`/api/v1/accounts/${accountId}/challenge-profile/pin`, {
    method: 'POST',
    body: JSON.stringify({ is_rule_pinned: isPinned }),
  });
}

export async function fetchAppliedRules(accountId: number): Promise<AppliedRulesResponse> {
  return request<AppliedRulesResponse>(
    `/api/v1/accounts/${accountId}/challenge-profile/applied-rules`
  );
}

export async function fetchAvailableUpdates(accountId: number): Promise<AvailableUpdatesResponse> {
  return request<AvailableUpdatesResponse>(
    `/api/v1/accounts/${accountId}/challenge-profile/available-updates`
  );
}

export async function confirmApplicability(
  accountId: number,
  notes?: string
): Promise<AccountChallengeProfile> {
  return request<AccountChallengeProfile>(
    `/api/v1/accounts/${accountId}/challenge-profile/confirm-applicability`,
    {
      method: 'POST',
      body: JSON.stringify({ notes }),
    }
  );
}

// ============================================================================
// Official Rules Discovery API
// ============================================================================

export async function discoverChallengeRules(
  payload: RuleDiscoveryRequest
): Promise<RuleDiscoveryResponse> {
  return request<RuleDiscoveryResponse>('/api/v1/challenge-rules/discover', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function applyDiscoveredChallengeRules(
  accountId: number,
  payload: ApplyDiscoveredRulesRequest
): Promise<ApplyDiscoveredRulesResponse> {
  return request<ApplyDiscoveredRulesResponse>(
    `/api/v1/accounts/${accountId}/challenge-profile/apply-discovered`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

