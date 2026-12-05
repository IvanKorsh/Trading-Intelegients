import { request } from './client';

export interface DelayedReviewQueueMetrics {
  available_count: number;
  upcoming_count: number;
  unresolved_count: number;
  completed_count: number;
}

export interface SetupFactorBrief {
  id: number;
  name: string;
  category: string;
}

export interface BlockAttachmentItem {
  attachment_id: number;
  order_index: number;
  url: string;
  original_filename: string;
  file_size: number;
}

export interface DescriptionBlockItem {
  id: number;
  idea_id: number;
  section: 'analysis' | 'review';
  timeframe?: string;
  asset?: string;
  order_index: number;
  content: string;
  attachments: BlockAttachmentItem[];
  created_at: string;
}

export interface DelayedReviewCandidate {
  execution_id: number;
  idea_id: number;
  instrument: string;
  instrument_category: string;
  title?: string;
  direction: 'Long' | 'Short' | string;
  entry_date: string;
  entry_time?: string;
  exit_date?: string;
  exit_time?: string;
  timezone: string;
  trading_session?: string;
  actual_risk_pct: number;
  planned_rr?: number;
  realized_r?: number;
  calculated_pnl_pct?: number;
  pnl_amount?: number;
  result: string;
  exit_reason?: string;
  management_reason?: string;
  management_comment?: string;
  strategy_id?: number;
  strategy_name?: string;
  strategy_version?: string;
  factors: SetupFactorBrief[];
  blocks: DescriptionBlockItem[];
  hours_since_exit: number;
  eligible_at: string;
}

export interface DelayedReviewCreate {
  execution_id: number;
  blind_mode_used: boolean;
  entry_rating?: number;
  discipline_rating?: number;
  management_rating?: number;
  psychology_rating?: number;
  exit_rating?: number;
  answers?: string;
  key_takeaway?: string;
  action_items?: string;
  form_version?: number;
}

export interface DelayedReviewResponse {
  id: number;
  execution_id: number;
  status: string;
  blind_mode_used: boolean;
  entry_rating?: number;
  discipline_rating?: number;
  management_rating?: number;
  psychology_rating?: number;
  exit_rating?: number;
  answers?: string;
  key_takeaway?: string;
  action_items?: string;
  form_version: number;
  created_at: string;
  updated_at: string;
}

export interface DelayedReviewHistoryItem {
  id: number;
  execution_id: number;
  idea_id: number;
  instrument: string;
  direction: string;
  exit_date?: string;
  result: string;
  realized_r?: number;
  blind_mode_used: boolean;
  entry_rating?: number;
  discipline_rating?: number;
  management_rating?: number;
  psychology_rating?: number;
  exit_rating?: number;
  key_takeaway?: string;
  reviewed_at: string;
}

export interface DelayedReviewDetailResponse {
  review: DelayedReviewResponse;
  execution: {
    id: number;
    idea_id: number;
    account_id: number;
    account_name?: string;
    direction: string;
    entry_date: string;
    entry_time?: string;
    exit_date?: string;
    exit_time?: string;
    timezone: string;
    trading_session?: string;
    actual_risk_pct: number;
    planned_rr?: number;
    realized_r?: number;
    calculated_pnl_pct?: number;
    pnl_amount?: number;
    result: string;
    discipline_entry?: string;
    discipline_management?: string;
    discipline_exit?: string;
    exit_reason?: string;
    management_reason?: string;
    management_comment?: string;
  };
  idea_id: number;
  instrument: string;
  title?: string;
  strategy_name?: string;
  factors: SetupFactorBrief[];
  blocks: DescriptionBlockItem[];
}

export const delayedReviewApi = {
  getQueueMetrics: async (): Promise<DelayedReviewQueueMetrics> => {
    return request<DelayedReviewQueueMetrics>('/api/v1/delayed-review/queue-metrics');
  },

  getRandomCandidate: async (excludeIds?: number[]): Promise<DelayedReviewCandidate | null> => {
    const params = new URLSearchParams();
    if (excludeIds && excludeIds.length > 0) {
      params.append('exclude_ids', excludeIds.join(','));
    }
    const queryString = params.toString() ? `?${params.toString()}` : '';
    return request<DelayedReviewCandidate | null>(`/api/v1/delayed-review/random${queryString}`);
  },

  getCandidateById: async (executionId: number): Promise<DelayedReviewCandidate> => {
    return request<DelayedReviewCandidate>(`/api/v1/delayed-review/candidate/${executionId}`);
  },

  submitDelayedReview: async (data: DelayedReviewCreate): Promise<DelayedReviewResponse> => {
    return request<DelayedReviewResponse>('/api/v1/delayed-review', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  getHistory: async (): Promise<DelayedReviewHistoryItem[]> => {
    return request<DelayedReviewHistoryItem[]>('/api/v1/delayed-review/history');
  },

  getReviewDetail: async (reviewId: number): Promise<DelayedReviewDetailResponse> => {
    return request<DelayedReviewDetailResponse>(`/api/v1/delayed-review/${reviewId}`);
  },
};
