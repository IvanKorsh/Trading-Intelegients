export type DirectionType = 'Long' | 'Short';
export type ResultType = 'Win' | 'Lose' | 'BE' | 'Missed' | 'Open' | 'Unspecified';
export type ExitReasonType = 'Stop Loss' | 'Take Profit' | 'Break-even Stop' | 'Manual Exit' | 'Other';
export type SectionType = 'analysis' | 'review';
export type IdeaStatusType = 'open' | 'closed' | 'cancelled' | 'missed' | 'planned' | 'in_progress';
export type DisciplineType = 'followed' | 'deviated' | 'unrated';
export type EntryTimeSourceType = 'auto' | 'confirmed' | 'manual' | 'legacy_unverified';
export type ExitDateSourceType = 'inferred_import_same_day' | 'confirmed' | 'manual';

export interface Account {
  id: number;
  name: string;
  provider: string;
  account_type: string;
  initial_balance?: number;
  currency: string;
  default_risk_pct: number;
  is_active: boolean;
  executions_count?: number;
}

export interface InstrumentCatalogItem {
  id: number;
  symbol: string;
  category: string;
  display_name?: string;
  is_favorite: boolean;
  is_active: boolean;
  description?: string;
  last_used_at: string;
}

export interface StrategyCatalogItem {
  id: number;
  name: string;
  description?: string;
  target_markets?: string;
  target_sessions?: string;
  timeframes?: string;
  rules_notes?: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface SetupFactorCatalogItem {
  id: number;
  name: string;
  category: string;
  is_active: boolean;
  created_at?: string;
}

export interface ExecutionFormItem {
  id?: number;
  account_id: number;
  direction: DirectionType;
  entry_date: string;
  entry_time?: string;
  exit_date?: string;
  exit_time?: string;
  exit_date_source?: ExitDateSourceType;
  timezone: string;
  entry_time_source: EntryTimeSourceType;
  actual_risk_pct: number;
  planned_rr?: number;
  target_pct?: number;
  realized_r?: number;
  calculated_pnl_pct?: number;
  pnl_amount?: number;
  result: ResultType;
  discipline_entry: DisciplineType;
  discipline_management: DisciplineType;
  discipline_exit: DisciplineType;
  management_tags: string[];
  management_reason?: string;
  management_comment?: string;
  exit_reason?: ExitReasonType | string;
  exit_attachment_id?: number | null;
  exit_attachment?: AttachmentItem | null;
  entry_price?: number;
  sl_price?: number;
  tp_price?: number;
  post_exit_audit_json?: string;
  client_temp_id?: string;
}

export interface AttachmentItem {
  attachment_id: number;
  order_index: number;
  url: string;
  original_filename: string;
  file_size: number;
}

export interface DescriptionBlockFormItem {
  id?: number;
  section: SectionType;
  timeframe?: string;
  asset?: string;
  order_index: number;
  content: string;
  attachment_ids: number[];
  attachments_preview?: AttachmentItem[];
}

export type PlaybookType = 'reference_setup' | 'learning_mistake' | 'special_case';

export interface TradeIdeaFormData {
  client_id: string;
  draft_id?: string;
  instrument: string;
  instrument_category?: string;
  title?: string;
  status: IdeaStatusType;
  strategy_id?: number;
  strategy_version?: string;
  is_playbook_example?: boolean;
  playbook_type?: PlaybookType | null;
  playbook_notes?: string | null;
  post_exit_note?: string;
  factor_ids: number[];
  executions: ExecutionFormItem[];
  blocks: DescriptionBlockFormItem[];
}

export interface UploadAttachmentResponse {
  id: number;
  url: string;
  file_hash: string;
  original_filename: string;
  mime_type: string;
  file_size: number;
  is_new: boolean;
}
