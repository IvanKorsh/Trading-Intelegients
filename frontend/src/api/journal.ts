import { request } from './client';
import type { TradeIdeaFormData } from '../types/trade';

export interface TradeIdeaDetail {
  id: number;
  client_id: string;
  instrument: string;
  instrument_category: string;
  title?: string;
  status: string;
  strategy_id?: number;
  strategy_name?: string;
  strategy_version?: string;
  is_playbook_example?: boolean;
  playbook_type?: 'reference_setup' | 'learning_mistake' | 'special_case' | null;
  playbook_notes?: string | null;
  post_exit_note?: string;
  created_at: string;
  updated_at: string;
  factors?: Array<{
    id: number;
    name: string;
    category: string;
  }>;
  executions: Array<{
    id: number;
    account_id: number;
    account_name?: string;
    direction: 'Long' | 'Short';
    entry_date: string;
    entry_time?: string;
    exit_date?: string;
    exit_time?: string;
    exit_date_source?: string;
    timezone?: string;
    entry_time_source?: string;
    trading_session?: string;
    actual_risk_pct: number;
    target_pct?: number;
    realized_r?: number;
    planned_rr?: number;
    calculated_pnl_pct?: number;
    result: string;
    discipline_entry?: string;
    discipline_management?: string;
    discipline_exit?: string;
    management_tags?: string[];
    management_reason?: string;
    management_comment?: string;
    exit_reason?: string;
    exit_attachment_id?: number | null;
    entry_price?: number;
    sl_price?: number;
    tp_price?: number;
    post_exit_audit_json?: string;
    exit_attachment?: {
      attachment_id: number;
      order_index?: number;
      url: string;
      original_filename: string;
      file_size: number;
    } | null;
  }>;
  blocks: Array<{
    id: number;
    section: 'analysis' | 'review';
    timeframe?: string;
    asset?: string;
    order_index: number;
    content: string;
    attachments: Array<{
      attachment_id: number;
      order_index: number;
      url: string;
      original_filename: string;
      file_size: number;
    }>;
  }>;
}

export async function createTradeIdea(data: TradeIdeaFormData): Promise<TradeIdeaDetail> {
  return request<TradeIdeaDetail>('/api/v1/journal/ideas', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function getTradeIdea(id: number): Promise<TradeIdeaDetail> {
  return request<TradeIdeaDetail>(`/api/v1/journal/ideas/${id}`);
}

export async function updateTradeIdea(id: number, data: Partial<TradeIdeaFormData>): Promise<TradeIdeaDetail> {
  return request<TradeIdeaDetail>(`/api/v1/journal/ideas/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export interface JournalExecutionItem {
  id: number;
  account_id: number;
  account_name: string;
  direction: 'Long' | 'Short';
  entry_date: string;
  entry_time?: string;
  exit_date?: string;
  exit_time?: string;
  exit_date_source?: string;
  trading_session?: string;
  actual_risk_pct: number;
  planned_rr?: number;
  target_pct?: number;
  realized_r?: number;
  calculated_pnl_pct?: number;
  pnl_amount?: number;
  result: string;
  exit_reason?: string;
  management_comment?: string;
  entry_price?: number;
  sl_price?: number;
  tp_price?: number;
  post_exit_audit_json?: string;
  discipline_entry?: string;
  discipline_management?: string;
  discipline_exit?: string;
  is_inconsistent?: boolean;
}

export interface JournalItem {
  idea_id: number;
  execution_id?: number;
  client_id: string;
  instrument: string;
  instrument_category: string;
  title?: string;
  status: string;
  strategy_id?: number;
  strategy_name?: string;
  strategy_version?: string;
  post_exit_note?: string;
  created_at: string;
  executions_count: number;
  attachments_count: number;
  factors?: Array<{
    id: number;
    name: string;
    category?: string;
  }>;
  account_id: number;
  account_name: string;
  direction: 'Long' | 'Short';
  entry_date: string;
  entry_time?: string;
  trading_session?: string;
  actual_risk_pct: number;
  planned_rr?: number;
  realized_r?: number;
  calculated_pnl_pct?: number;
  result: string;
  exit_reason?: string;
  is_playbook_example?: boolean;
  playbook_type?: 'reference_setup' | 'learning_mistake' | 'special_case' | null;
  playbook_notes?: string | null;
  executions?: JournalExecutionItem[];
}

export interface QuickClosePayload {
  exit_date: string;
  exit_time?: string;
  realized_r?: number;
  calculated_pnl_pct?: number;
  pnl_amount?: number;
  result: 'Win' | 'Lose' | 'BE';
  discipline_entry?: string;
  discipline_management?: string;
  discipline_exit?: string;
  management_tags?: string[];
  management_reason?: string;
  management_comment?: string;
  exit_reason?: string;
  exit_attachment_id?: number | null;
  review_blocks?: Array<{
    id?: number;
    section?: 'review';
    order_index?: number;
    content: string;
    attachment_ids: number[];
  }>;
}

export async function quickCloseExecution(
  executionId: number,
  data: QuickClosePayload
): Promise<TradeIdeaDetail> {
  return request<TradeIdeaDetail>(`/api/v1/journal/executions/${executionId}/quick-close`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export interface JournalSummary {
  total_ideas: number;
  closed_count: number;
  open_count: number;
  missed_count: number;
  wins_count: number;
  losses_count: number;
  be_count: number;
  winrate?: number | null;
  expectancy?: number | null;
  net_r: number;
  null_r_count: number;
}

export interface JournalListResponse {
  items: JournalItem[];
  total_count: number;
  limit: number;
  offset: number;
  summary?: JournalSummary | null;
}

export interface JournalFilterParams {
  instrument?: string;
  account_id?: number;
  strategy_id?: number;
  is_playbook_example?: boolean;
  playbook_type?: string;
  direction?: string;
  result?: string;
  start_date?: string;
  end_date?: string;
  sort_order?: 'desc' | 'asc' | 'newest' | 'oldest';
  limit?: number;
  offset?: number;
}

export async function listJournal(params: JournalFilterParams = {}): Promise<JournalListResponse> {
  const query = new URLSearchParams();
  if (params.instrument) query.set('instrument', params.instrument);
  if (params.account_id) query.set('account_id', String(params.account_id));
  if (params.strategy_id !== undefined) query.set('strategy_id', String(params.strategy_id));
  if (params.is_playbook_example !== undefined) query.set('is_playbook_example', String(params.is_playbook_example));
  if (params.playbook_type && params.playbook_type !== 'All') query.set('playbook_type', params.playbook_type);
  if (params.direction && params.direction !== 'All') query.set('direction', params.direction);
  if (params.result && params.result !== 'All') query.set('result', params.result);
  if (params.start_date) query.set('start_date', params.start_date);
  if (params.end_date) query.set('end_date', params.end_date);
  if (params.sort_order) query.set('sort_order', params.sort_order);
  if (params.limit) query.set('limit', String(params.limit));
  if (params.offset !== undefined) query.set('offset', String(params.offset));

  const qs = query.toString();
  return request<JournalListResponse>(`/api/v1/journal${qs ? `?${qs}` : ''}`);
}

export async function deleteTradeIdea(id: number): Promise<void> {
  return request<void>(`/api/v1/journal/ideas/${id}`, {
    method: 'DELETE',
  });
}
