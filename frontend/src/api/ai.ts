import { request } from './client';

export interface SourceReference {
  source_type: string;
  id?: number;
  identifier: string;
  field?: string;
  note?: string;
}

export interface ReferencedEntity {
  entity_type: string;
  id: number;
  title: string;
  subtitle?: string;
}

export interface TradeIntelligenceResponse {
  idea_id: number;
  instrument: string;
  strategy_name?: string;
  analysis_status: 'COMPLETED' | 'LIMITED' | 'INSUFFICIENT_DATA' | 'ERROR' | string;
  missing_data_reasons?: string[];
  strategy_adherence: 'high' | 'moderate' | 'low' | 'violation' | 'unrated' | string;
  strategy_adherence_explanation: string;
  entry_quality_score?: number;
  entry_quality_assessment: string;
  management_quality_score?: number;
  management_quality_assessment: string;
  exit_quality_score?: number;
  exit_quality_assessment: string;
  strengths: string[];
  process_violations: string[];
  actionable_steps: string[];
  facts: string[];
  hypotheses: string[];
  recommendations: string[];
  source_references: SourceReference[];
  requested_model?: string;
  actual_model?: string;
  is_fallback?: boolean;
  fallback_reason?: string | null;
  sample_info?: Record<string, any>;
  trade_source?: string;
  tokens_used: number;
  estimated_cost_usd: number;
  provider: string;
  model: string;
  analyzed_at: string;
}

export interface PerformanceIntelligenceResponse {
  sample_size: number;
  small_sample_warning: boolean;
  confidence_level: 'low' | 'moderate' | 'high' | string;
  analysis_summary: string;
  strengths_summary: string[];
  discipline_patterns: string[];
  psychological_patterns: string[];
  recurring_errors: string[];
  key_risks: string[];
  actionable_recommendations: string[];
  source_metrics: Record<string, any>;
  source_references: SourceReference[];
  requested_model?: string;
  actual_model?: string;
  is_fallback?: boolean;
  fallback_reason?: string | null;
  sample_info?: Record<string, any>;
  trade_source?: string;
  tokens_used: number;
  estimated_cost_usd: number;
  provider: string;
  model: string;
  analyzed_at: string;
}

export interface MentorChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp?: string;
}

export interface MentorChatRequest {
  message: string;
  history?: MentorChatMessage[];
  idea_id?: number;
  strategy_id?: number;
  trade_source?: string;
}

export interface MentorChatResponse {
  reply: string;
  referenced_entities: ReferencedEntity[];
  suggested_followups: string[];
  tokens_used: number;
  estimated_cost_usd: number;
  provider: string;
  model: string;
}

export interface AIStatusResponse {
  provider: string;
  model: string;
  has_api_key: boolean;
  is_mock: boolean;
  ai_enabled: boolean;
  active_connection_id?: string | null;
  total_requests: number;
  total_tokens: number;
  total_cost_usd: number;
  budget_limit_usd: number;
}

export interface AIConnection {
  id: string;
  name: string;
  provider: string;
  model: string;
  base_url: string;
  is_active: boolean;
  has_api_key: boolean;
  masked_key: string;
  created_at?: string;
  updated_at?: string;
}

export interface AIConnectionCreate {
  name: string;
  provider: string;
  model: string;
  base_url?: string;
  api_key?: string;
  is_active?: boolean;
}

export interface AIConnectionUpdate {
  name?: string;
  provider?: string;
  model?: string;
  base_url?: string;
  api_key?: string;
  is_active?: boolean;
}

export interface AITestConnectionRequest {
  provider: string;
  model: string;
  api_key?: string;
  base_url?: string;
  connection_id?: string;
}

export interface AITestConnectionResponse {
  status: 'ok' | 'error';
  latency_ms: number;
  message: string;
}

export interface AIGlobalSettings {
  ai_enabled: boolean;
}

export interface AIModelInfo {
  id: string;
  name: string;
  description?: string;
  context_window?: number;
  input_token_limit?: number;
  output_token_limit?: number;
  capabilities?: string[];
}

export interface AIModelDiscoverRequest {
  provider?: string;
  connection_id?: string;
  api_key?: string;
  base_url?: string;
}

export interface AIModelDiscoverResponse {
  provider: string;
  models: AIModelInfo[];
  count: number;
}

export const aiApi = {
  getStatus: async (): Promise<AIStatusResponse> => {
    return request<AIStatusResponse>('/api/v1/ai/status');
  },

  discoverModels: async (req: AIModelDiscoverRequest = {}): Promise<AIModelDiscoverResponse> => {
    return request<AIModelDiscoverResponse>('/api/v1/ai/models/discover', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  },

  getModels: async (): Promise<AIModelDiscoverResponse> => {
    return request<AIModelDiscoverResponse>('/api/v1/ai/models');
  },

  getAvailableModels: async (): Promise<AIModelDiscoverResponse> => {
    return request<AIModelDiscoverResponse>('/api/v1/ai/models');
  },

  getConnections: async (): Promise<AIConnection[]> => {
    return request<AIConnection[]>('/api/v1/ai/connections');
  },

  createConnection: async (payload: AIConnectionCreate): Promise<AIConnection> => {
    return request<AIConnection>('/api/v1/ai/connections', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateConnection: async (id: string, payload: AIConnectionUpdate): Promise<AIConnection> => {
    return request<AIConnection>(`/api/v1/ai/connections/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteConnection: async (id: string): Promise<{ ok: boolean; deleted_id: string }> => {
    return request<{ ok: boolean; deleted_id: string }>(`/api/v1/ai/connections/${id}`, {
      method: 'DELETE',
    });
  },

  activateConnection: async (id: string): Promise<AIConnection> => {
    return request<AIConnection>(`/api/v1/ai/connections/${id}/activate`, {
      method: 'POST',
    });
  },

  testConnection: async (payload: AITestConnectionRequest): Promise<AITestConnectionResponse> => {
    return request<AITestConnectionResponse>('/api/v1/ai/connections/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getSettings: async (): Promise<AIGlobalSettings> => {
    return request<AIGlobalSettings>('/api/v1/ai/settings');
  },

  updateSettings: async (settings: AIGlobalSettings): Promise<AIGlobalSettings> => {
    return request<AIGlobalSettings>('/api/v1/ai/settings', {
      method: 'POST',
      body: JSON.stringify(settings),
    });
  },

  getTradeIntelligence: async (ideaId: number, includeScreenshots: boolean = false, language: string = 'uk'): Promise<TradeIntelligenceResponse> => {
    return request<TradeIntelligenceResponse>('/api/v1/ai/trade-intelligence', {
      method: 'POST',
      body: JSON.stringify({
        idea_id: ideaId,
        include_screenshots_analysis: includeScreenshots,
        language,
      }),
    });
  },

  getCachedTradeIntelligence: async (ideaId: number, tradeSource?: string): Promise<TradeIntelligenceResponse | null> => {
    const qs = tradeSource ? `?trade_source=${encodeURIComponent(tradeSource)}` : '';
    return request<TradeIntelligenceResponse | null>(`/api/v1/ai/trade-intelligence/cached/${ideaId}${qs}`);
  },

  getPerformanceIntelligence: async (filters: Record<string, any> = {}): Promise<PerformanceIntelligenceResponse> => {
    return request<PerformanceIntelligenceResponse>('/api/v1/ai/performance-intelligence', {
      method: 'POST',
      body: JSON.stringify(filters),
    });
  },

  postMentorChat: async (req: MentorChatRequest): Promise<MentorChatResponse> => {
    return request<MentorChatResponse>('/api/v1/ai/mentor/chat', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  },

  getContinuousProfile: async (tradeSource?: string): Promise<ContinuousProfileResponse> => {
    const qs = tradeSource ? `?trade_source=${encodeURIComponent(tradeSource)}` : '';
    return request<ContinuousProfileResponse>(`/api/v1/ai/continuous/profile${qs}`);
  },

  getContinuousQueue: async (tradeSource?: string): Promise<ContinuousQueueResponse> => {
    const qs = tradeSource ? `?trade_source=${encodeURIComponent(tradeSource)}` : '';
    return request<ContinuousQueueResponse>(`/api/v1/ai/continuous/queue${qs}`);
  },

  runBatchAnalysis: async (req: BatchAnalysisRequest): Promise<BatchAnalysisResponse> => {
    return request<BatchAnalysisResponse>('/api/v1/ai/continuous/batch', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  },

  translateContent: async (req: AITranslateRequest): Promise<AITranslateResponse> => {
    return request<AITranslateResponse>('/api/v1/ai/translate', {
      method: 'POST',
      body: JSON.stringify(req),
    });
  },

  quickSwitchModel: async (model: string): Promise<QuickModelSwitchResponse> => {
    return request<QuickModelSwitchResponse>('/api/v1/ai/models/quick-switch', {
      method: 'POST',
      body: JSON.stringify({ model }),
    });
  },
};

// --- Continuous Intelligence & Batch Types ---

export interface BehavioralPattern {
  name: string;
  type: 'confirmed_fact' | 'hypothesis' | 'observation' | string;
  recurrence_count: number;
  sample_size: number;
  evidence_idea_ids: number[];
  trend: 'improving' | 'stable' | 'worsening' | string;
  description: string;
}

export interface RecurringError {
  title: string;
  category: 'entry' | 'management' | 'exit' | 'risk' | string;
  occurrences: number;
  impact_r?: number | null;
  recommendation: string;
}

export interface RollingWindowMetrics {
  count: number;
  winrate?: number | null;
  expectancy_r?: number | null;
  net_r?: number | null;
  profit_factor?: number | null;
  plan_adherence_pct?: number | null;
  be_rate?: number | null;
  premature_be_rate?: number | null;
  plan_compliant_be_rate?: number | null;
  unknown_be_rate?: number | null;
  avg_risk_pct?: number | null;
  is_sample_sufficient?: boolean;
}

export interface StrategyDisciplineComparison {
  strategy_id: number;
  strategy_name: string;
  trades_count: number;
  winrate?: number | null;
  expectancy_r?: number | null;
  plan_adherence_pct?: number | null;
}

export interface TrendComparison {
  total_closed_executions: number;
  rolling_10: RollingWindowMetrics;
  rolling_20: RollingWindowMetrics;
  rolling_50: RollingWindowMetrics;
  discipline_trajectory: 'improving' | 'stable' | 'declining' | string;
  strategy_breakdown: StrategyDisciplineComparison[];
}

export interface RunHistoryItem {
  run_id: string;
  created_at: string;
  provider: string;
  model: string;
  ideas_count: number;
  executions_count: number;
  tokens_used: number;
  cost_usd: number;
  status: string;
}

export interface ContinuousProfileResponse {
  total_journal_trades: number;
  total_executions: number;
  total_trades_analyzed: number;
  total_executions_analyzed: number;
  pending_trades_count: number;
  up_to_date_count: number;
  last_updated_at?: string | null;
  active_model?: string | null;
  confidence_level: 'low' | 'moderate' | 'high' | 'none' | string;
  summary: string;
  behavioral_patterns: BehavioralPattern[];
  recurring_errors: RecurringError[];
  positive_changes: string[];
  actionable_priorities: string[];
  trend_comparison?: TrendComparison | null;
  runs_history: RunHistoryItem[];
  trade_source?: string;
  analyzed_source?: string;
  language?: string;
  is_small_sample?: boolean;
}

export interface QueueItem {
  idea_id: number;
  instrument: string;
  title: string;
  executions_count: number;
  status: 'NEW' | 'MODIFIED' | 'UP_TO_DATE' | string;
  last_analyzed_at?: string | null;
  fingerprint: string;
}

export interface ContinuousQueueResponse {
  total_journal_trades: number;
  total_executions: number;
  analyzed_trades_count: number;
  up_to_date_count: number;
  new_count: number;
  modified_count: number;
  pending_count: number;
  estimated_tokens: number;
  estimated_cost_usd: number;
  cost_disclaimer: string;
  queue: QueueItem[];
  trade_source?: string;
  is_small_sample?: boolean;
}

export interface BatchAnalysisRequest {
  batch_size?: number;
  max_trades?: number;
  user_confirmed_cost?: boolean;
  trade_source?: string;
  language?: string;
}

export interface BatchAnalysisResponse {
  status: 'completed' | 'no_new_trades' | 'error' | string;
  run_id?: string;
  message?: string;
  processed_count: number;
  executions_count: number;
  tokens_used: number;
  cost_usd: number;
  remaining_queue_count: number;
  model?: string;
  profile_summary?: string;
  trade_source?: string;
  language?: string;
}

export interface AITranslateRequest {
  content_type: 'continuous_profile' | 'trade_intelligence' | 'performance_intelligence' | string;
  content_id?: string;
  target_language?: 'uk' | 'en' | string;
}

export interface AITranslateResponse {
  content_type: string;
  content_id: string;
  target_language: string;
  translated_data: Record<string, any>;
  from_cache: boolean;
}

export interface QuickModelSwitchRequest {
  model: string;
}

export interface QuickModelSwitchResponse {
  status: string;
  provider: string;
  previous_model: string;
  active_model: string;
  message: string;
}
