import { request } from './client';

export interface UploadedFileResponse {
  file_token: string;
  detected_format: string;
  original_filename: string;
  total_rows: number;
  columns: string[];
  preview_rows: Record<string, any>[];
  extracted_images_count: number;
  warnings: string[];
}

export interface MappingSuggestionRequest {
  columns: string[];
  sample_rows?: Record<string, any>[];
  use_ai?: boolean;
}

export interface MappingSuggestionResponse {
  mapping: Record<string, string>;
  confidence: Record<string, number>;
  field_descriptions: Record<string, string>;
  unmapped_columns: string[];
  detected_dialect?: string;
  ai_reasoning?: string;
}

export interface AttachmentPreviewItem {
  relative_path: string;
  original_filename: string;
  category: 'shared_analysis' | 'execution_exit' | 'unclassified';
  link_status: 'matched' | 'needs_manual_review' | 'unmatched';
  file_size: number;
  preview_url?: string;
  sha256?: string;
  error_message?: string;
}

export interface DryRunRecordPreview {
  row_index: number;
  status: 'valid' | 'warning' | 'error' | 'duplicate';
  messages: string[];
  symbol?: string;
  direction?: string;
  entry_date?: string;
  exit_date?: string;
  entry_price?: number;
  exit_price?: number;
  quantity?: number;
  pnl?: number;
  realized_r?: number;
  result?: string;
  strategy_name?: string;
  account_name?: string;
  matched_image_count: number;
  source_record_id?: string;
  notion_page_id?: string;
  attachments?: AttachmentPreviewItem[];
  raw_data: Record<string, any>;
}

export interface DryRunSummary {
  total_rows: number;
  valid_rows: number;
  warning_rows: number;
  error_rows: number;
  duplicate_rows: number;
  total_pnl: number;
  avg_r?: number;
  win_count: number;
  lose_count: number;
  be_count: number;
  zero_r_anomalies: number;
  can_commit: boolean;
  total_attachments_found?: number;
  total_attachments_mapped?: number;
  attachments_need_review?: number;
  attachments_unimportable?: number;
  account_breakdown?: Record<string, {
    source_name?: string;
    count: number;
    pnl: number;
    r_sum: number;
    avg_r: number;
    win_count: number;
    lose_count: number;
    be_count: number;
    exists_in_db: boolean;
    target_account_id?: number | null;
    target_account_name?: string | null;
    matched_candidate_id?: number | null;
    matched_candidate_name?: string | null;
    is_new_account?: boolean;
  }>;
}

export interface DryRunResponse {
  summary: DryRunSummary;
  preview_records: DryRunRecordPreview[];
  warnings: string[];
}

export interface DryRunRequest {
  file_token: string;
  mapping: Record<string, string>;
  default_account_id?: number;
  default_strategy_id?: number;
  default_instrument_id?: number;
  conflict_resolution?: 'skip' | 'import_as_new';
  account_mapping?: Record<string, number | null>;
}

export interface CommitImportRequest {
  file_token: string;
  mapping: Record<string, string>;
  batch_name?: string;
  default_account_id?: number;
  default_strategy_id?: number;
  default_instrument_id?: number;
  conflict_resolution?: 'skip' | 'import_as_new';
  attachment_decisions?: Record<string, { relative_path: string; category: string; include: boolean }[]>;
  account_mapping?: Record<string, number | null>;
}

export interface CommitImportResponse {
  batch_id: number;
  batch_name: string;
  backup_file?: string;
  total_rows: number;
  imported_ideas: number;
  imported_executions: number;
  imported_attachments: number;
  skipped_rows: number;
  error_rows: number;
  status: string;
  message: string;
}

export interface ImportBatchSummary {
  id: number;
  batch_name: string;
  source_filename: string;
  file_format: string;
  total_rows: number;
  imported_count: number;
  skipped_count: number;
  error_count: number;
  status: string;
  pre_backup_path?: string;
  created_at: string;
  rolled_back_at?: string;
}

export interface ImportRecordSummary {
  id: number;
  row_index: number;
  status: string;
  error_message?: string;
  created_idea_id?: number;
  created_execution_id?: number;
  raw_data?: Record<string, any>;
}

export interface ImportBatchDetail extends ImportBatchSummary {
  records: ImportRecordSummary[];
}

export interface RollbackResponse {
  batch_id: number;
  rolled_back_ideas: number;
  rolled_back_executions: number;
  rolled_back_attachments: number;
  skipped_modified_executions: number;
  status: string;
  message: string;
}

export const importApi = {
  uploadFile: async (file: File): Promise<UploadedFileResponse> => {
    const formData = new FormData();
    formData.append('file', file);
    return request<UploadedFileResponse>('/api/v1/import/upload', {
      method: 'POST',
      body: formData,
    });
  },

  suggestMapping: async (data: MappingSuggestionRequest): Promise<MappingSuggestionResponse> => {
    return request<MappingSuggestionResponse>('/api/v1/import/suggest-mapping', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  dryRun: async (data: DryRunRequest): Promise<DryRunResponse> => {
    return request<DryRunResponse>('/api/v1/import/dry-run', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  commit: async (data: CommitImportRequest): Promise<CommitImportResponse> => {
    return request<CommitImportResponse>('/api/v1/import/commit', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  getBatches: async (): Promise<ImportBatchSummary[]> => {
    return request<ImportBatchSummary[]>('/api/v1/import/batches');
  },

  getBatchDetail: async (batchId: number): Promise<ImportBatchDetail> => {
    return request<ImportBatchDetail>(`/api/v1/import/batches/${batchId}`);
  },

  rollbackBatch: async (batchId: number): Promise<RollbackResponse> => {
    return request<RollbackResponse>(`/api/v1/import/batches/${batchId}/rollback`, {
      method: 'POST',
    });
  },
};
