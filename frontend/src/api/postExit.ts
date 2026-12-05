import { request } from './client';

export interface PostExitCandle {
  time: number; // Unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface PostExitCandidateItem {
  execution_id: number;
  idea_id: number;
  symbol: string;
  direction: string;
  account_id: number;
  account_name: string;
  exit_date: string | null;
  exit_time: string | null;
  exit_reason: string | null;
  result: string;
  realized_r: number | null;
  planned_rr: number | null;
  status: 'ready' | 'pending' | 'insufficient_data' | 'market_data_unavailable' | 'incomplete_data' | 'needs_review';
  status_reason: string | null;
  best_r_from_entry?: number | null;
  worst_r_from_entry?: number | null;
  r_at_4h_from_entry?: number | null;
  post_exit_mfe_r: number | null;
  post_exit_mae_r: number | null;
  r_after_4h: number | null;
  summary_uk: string | null;
  summary_en: string | null;
  has_chart_data: boolean;
  exit_datetime_utc: string | null;
}

export interface PostExitDetailResponse {
  execution_id: number;
  symbol: string;
  direction: string;
  account_name?: string;
  status: string;
  status_reason?: string | null;
  entry_price: number;
  initial_sl: number;
  planned_tp?: number | null;
  actual_exit_price?: number | null;
  risk_distance: number;
  window_start_utc: string;
  window_end_utc: string;
  coverage_start_utc?: string | null;
  coverage_end_utc?: string | null;
  coverage_candles_count?: number;
  r_at_4h_timestamp_utc?: string | null;

  // 1. Entry-Anchored Metrics (Theoretical Trajectory from Entry)
  best_r_from_entry?: number | null;
  worst_r_from_entry?: number | null;
  r_at_4h_from_entry?: number | null;
  r_after_4h?: number | null;

  // 2. Post-Exit Movement (from actual Exit Price)
  post_exit_mfe_r?: number | null;
  post_exit_mae_r?: number | null;
  post_exit_change_at_4h_r?: number | null;

  tp_reached?: boolean;
  sl_reached?: boolean;
  return_to_entry?: boolean;
  tp_reached_time_utc?: string | null;
  sl_reached_time_utc?: string | null;
  return_to_entry_time_utc?: string | null;
  order_ambiguous?: boolean;
  summary_uk?: string | null;
  summary_en?: string | null;
  candles: PostExitCandle[];
  provider_label: string;
  exit_reason?: string | null;
  realized_r?: number | null;
  is_demo?: boolean;
}

export async function fetchPostExitCandidates(): Promise<PostExitCandidateItem[]> {
  return request<PostExitCandidateItem[]>('/api/v1/post-exit/candidates');
}

export async function fetchPostExitDetail(executionId: number): Promise<PostExitDetailResponse> {
  return request<PostExitDetailResponse>(`/api/v1/post-exit/${executionId}`);
}

export async function fetchDemoPostExitPreview(): Promise<PostExitDetailResponse> {
  return request<PostExitDetailResponse>('/api/v1/post-exit/demo-preview');
}

export async function runPostExitAnalysis(
  executionId: number,
  params: {
    entry_price?: number;
    initial_sl?: number;
    planned_tp?: number;
    exit_price?: number;
    exit_date?: string;
    exit_time?: string;
  }
): Promise<PostExitDetailResponse> {
  return request<PostExitDetailResponse>(`/api/v1/post-exit/${executionId}/run`, {
    method: 'POST',
    body: JSON.stringify(params),
  });
}
