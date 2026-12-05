import { request } from './client';

export interface DataIssueExecution {
  id: number;
  idea_id: number;
  account_id?: number | null;
  account_name?: string | null;
  instrument?: string | null;
  direction?: string | null;
  result?: string | null;
  realized_r?: number | null;
  entry_date?: string | null;
  issue_type?: string;
}

export interface SampleInfo {
  total_ideas: number;
  total_executions: number;
  closed_executions: number;
  open_executions: number;
  missed_ideas: number;
  eligible_closed_with_r: number;
  excluded_open: number;
  excluded_missed: number;
  excluded_null_r: number;
  excluded_no_exit_date: number;
  with_actual_exit_date?: number;
  with_fallback_date?: number;
  excluded_no_date?: number;
  trade_source?: string;
  is_small_sample?: boolean;
  undated_executions?: DataIssueExecution[];
}

export interface CoreMetrics {
  net_r: number | null;
  winrate: number | null;
  be_rate: number | null;
  expectancy: number | null;
  profit_factor: number | null;
  profit_factor_status: 'normal' | 'infinite_zero_losses' | 'zero_wins' | 'no_data';
  avg_win_r: number | null;
  avg_loss_r: number | null;
  avg_risk_pct: number | null;
  max_drawdown_r: number | null;
  max_drawdown_formatted: string | null;
  best_execution_r: number | null;
  worst_execution_r: number | null;
  recovery_factor: number | null;
  win_streak: number;
  loss_streak: number;
  total_wins: number;
  total_losses: number;
  total_be: number;
}

export interface EdgeConcentration {
  eligible: boolean;
  top_5_pct_wins_share: number | null;
  top_trades_count: number;
  top_trades_sum_r: number | null;
  gross_profit_r: number | null;
  reason: string | null;
  interpretation: string | null;
}

export interface ProgressMetric {
  rolling_expectancy_20: number | null;
  trend: 'improving' | 'deteriorating' | 'neutral' | 'insufficient_data';
}

export interface AnalyticsOverviewResponse {
  sample_info: SampleInfo;
  core_metrics: CoreMetrics;
  edge_concentration: EdgeConcentration;
  progress_metric: ProgressMetric;
}

export interface EquityCurvePoint {
  index: number;
  date: string;
  time?: string | null;
  realized_r: number;
  cum_r: number;
  drawdown_r: number;
  idea_id: number;
  execution_id: number;
  date_source?: 'exit_date' | 'historical_trade_date' | 'missing';
}

export interface MaxDrawdownInfo {
  depth_r: number;
  peak_cum_r: number;
  trough_cum_r: number;
  peak_date?: string | null;
  trough_date?: string | null;
  calculation_basis?: string | null;
  eod_depth_r?: number | null;
}

export interface RollingExpectancyPoint {
  index: number;
  rolling_exp: number;
}

export interface RDistribution {
  bins: string[];
  counts: number[];
}

export interface AnalyticsPerformanceResponse {
  sample_info: SampleInfo;
  sorting_rule: string;
  equity_curve: EquityCurvePoint[];
  max_drawdown?: MaxDrawdownInfo | null;
  rolling_expectancy_series: RollingExpectancyPoint[];
  rolling_expectancy_series_10?: RollingExpectancyPoint[];
  rolling_expectancy_series_50?: RollingExpectancyPoint[];
  r_distribution: RDistribution;
}

export interface DailyStats {
  net_r: number;
  trades_count: number;
  wins: number;
  losses: number;
  be: number;
  status: 'win' | 'loss' | 'be' | 'no_trades';
  idea_ids: number[];
  has_fallback_dates?: boolean;
  fallback_trades_count?: number;
}

export interface MonthlySummary {
  net_r: number;
  expectancy?: number | null;
  winrate?: number | null;
  total_closed: number;
  be_count: number;
}

export interface AnalyticsCalendarResponse {
  sample_info: SampleInfo;
  year: number;
  month: number;
  days: Record<string, DailyStats>;
  monthly_summary: MonthlySummary;
}

export interface BreakdownItem {
  key: string;
  label: string;
  total_trades: number;
  closed_trades: number;
  net_r: number;
  winrate?: number | null;
  expectancy?: number | null;
  profit_factor?: number | null;
  avg_r?: number | null;
  wins: number;
  losses: number;
  be: number;
  // Prop Challenge Profit Target Progress
  initial_balance?: number | null;
  profit_target_pct?: number | null;
  achieved_profit_pct?: number | null;
  achieved_profit_amount?: number | null;
  target_progress_pct?: number | null;
  remaining_pct_points?: number | null;
  target_status?: 'in_progress' | 'achieved' | 'loss' | 'insufficient_data' | 'no_target' | null;
}

export interface DisciplineMatrixCell {
  discipline_status: string;
  result_type: string;
  count: number;
  net_r: number;
}

export interface PlannedVsRealizedItem {
  execution_id: number;
  instrument: string;
  planned_rr?: number | null;
  realized_r: number;
  result: string;
}

export interface SlBeComparison {
  total_sl_moved_to_be: number;
  ended_in_be_0r: number;
  ended_in_win: number;
  ended_in_loss: number;
  net_r: number;
}

export interface DataCompletenessInfo {
  total_executions: number;
  with_confirmed_time: number;
  with_entry_time: number;
  with_exit_time: number;
  with_planned_rr: number;
  with_management_tags: number;
  with_entry_discipline: number;
  with_management_discipline: number;
  with_exit_discipline: number;
}

export interface RecentVsPriorComparison {
  eligible: boolean;
  recent_20_net_r?: number | null;
  recent_20_exp?: number | null;
  recent_20_winrate?: number | null;
  prior_20_net_r?: number | null;
  prior_20_exp?: number | null;
  prior_20_winrate?: number | null;
  delta_exp?: number | null;
}

export interface WindowBlockMetrics {
  sample_size: number;
  net_r: number | null;
  expectancy: number | null;
  winrate: number | null;
  profit_factor: number | null;
  wins: number;
  losses: number;
  be: number;
}

export interface WindowComparisonItem {
  window_size: number;
  eligible: boolean;
  status: 'full' | 'partial' | 'insufficient_data';
  status_message: string;
  recent: WindowBlockMetrics;
  prior: WindowBlockMetrics;
  delta_exp: number | null;
  delta_winrate: number | null;
  delta_profit_factor: number | null;
  delta_net_r: number | null;
}

export interface MistakeEvolutionItem {
  tag: string;
  label_uk: string;
  total_count: number;
  prior_count: number;
  recent_count: number;
  prior_pct: number;
  recent_pct: number;
  delta_pp: number;
  sample_size: number;
  trend: 'deteriorating' | 'improving' | 'unchanged';
}

export interface DisciplineGroupPerformance {
  group_name: string;
  label_uk: string;
  count: number;
  net_r: number;
  winrate: number | null;
  expectancy: number | null;
  avg_r: number | null;
  wins: number;
  losses: number;
  be: number;
}

export interface DisciplinePhaseComparison {
  phase_key: 'entry' | 'management' | 'exit';
  phase_label_uk: string;
  followed: DisciplineGroupPerformance;
  deviated: DisciplineGroupPerformance;
  unrated_count: number;
  total_count: number;
  adherence_pct: number | null;
}

export interface DisciplineVsPerformanceComparison {
  eligible: boolean;
  total_rated_count: number;
  total_unrated_count: number;
  is_small_sample: boolean;
  caveat_text: string;
  followed: DisciplineGroupPerformance;
  deviated: DisciplineGroupPerformance;
  phases: DisciplinePhaseComparison[];
}

export interface AnalyticsBreakdownsResponse {
  sample_info: SampleInfo;
  by_account: BreakdownItem[];
  by_instrument: BreakdownItem[];
  by_category: BreakdownItem[];
  by_direction: BreakdownItem[];
  by_session: BreakdownItem[];
  by_weekday?: BreakdownItem[];
  by_entry_hour?: BreakdownItem[];
  by_strategy: BreakdownItem[];
  by_factor: BreakdownItem[];
  by_risk_tier?: BreakdownItem[];
  by_management_tag: BreakdownItem[];
  by_month: BreakdownItem[];
  discipline_matrix: DisciplineMatrixCell[];
  discipline_matrix_management?: DisciplineMatrixCell[];
  discipline_matrix_exit?: DisciplineMatrixCell[];
  sl_be_comparison?: SlBeComparison | null;
  planned_vs_realized?: PlannedVsRealizedItem[];
  recent_vs_prior?: RecentVsPriorComparison | null;
  window_comparisons?: Record<string, WindowComparisonItem>;
  mistake_evolution?: MistakeEvolutionItem[];
  discipline_vs_performance?: DisciplineVsPerformanceComparison | null;
  data_completeness?: DataCompletenessInfo | null;
  unverified_time_count?: number;
}

export interface AnalyticsFilterParams {
  account_id?: number | null;
  instrument?: string;
  strategy_id?: number | null;
  factor_id?: number | null;
  direction?: string;
  trading_session?: string;
  start_date?: string;
  end_date?: string;
  date_mode?: string;
  idea_aggregation?: string;
  trade_source?: 'native' | 'all' | 'imported';
}

function buildQuery(params?: Record<string, any>): string {
  if (!params) return '';
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, val]) => {
    if (val !== undefined && val !== null && val !== '') {
      searchParams.append(key, String(val));
    }
  });
  const qs = searchParams.toString();
  return qs ? `?${qs}` : '';
}

export async function fetchAnalyticsOverview(filters?: AnalyticsFilterParams): Promise<AnalyticsOverviewResponse> {
  return request<AnalyticsOverviewResponse>(`/api/v1/analytics/overview${buildQuery(filters)}`);
}

export async function fetchAnalyticsPerformance(filters?: AnalyticsFilterParams): Promise<AnalyticsPerformanceResponse> {
  return request<AnalyticsPerformanceResponse>(`/api/v1/analytics/performance${buildQuery(filters)}`);
}

export async function fetchAnalyticsCalendar(
  year: number,
  month: number,
  filters?: AnalyticsFilterParams
): Promise<AnalyticsCalendarResponse> {
  const query = buildQuery({ year, month, ...filters });
  return request<AnalyticsCalendarResponse>(`/api/v1/analytics/calendar/daily${query}`);
}

export async function fetchAnalyticsBreakdowns(filters?: AnalyticsFilterParams): Promise<AnalyticsBreakdownsResponse> {
  return request<AnalyticsBreakdownsResponse>(`/api/v1/analytics/breakdowns${buildQuery(filters)}`);
}
