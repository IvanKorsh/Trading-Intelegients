from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field

class DataIssueExecution(BaseModel):
    id: int
    idea_id: int
    account_id: Optional[int] = None
    account_name: Optional[str] = None
    instrument: Optional[str] = None
    direction: Optional[str] = None
    result: Optional[str] = None
    realized_r: Optional[float] = None
    entry_date: Optional[str] = None
    issue_type: str = "missing_exit_date"

class SampleInfo(BaseModel):
    total_ideas: int = 0
    total_executions: int = 0
    closed_executions: int = 0
    open_executions: int = 0
    missed_ideas: int = 0
    eligible_closed_with_r: int = 0
    excluded_open: int = 0
    excluded_missed: int = 0
    excluded_null_r: int = 0
    excluded_no_exit_date: int = 0
    with_actual_exit_date: int = 0
    with_fallback_date: int = 0
    excluded_no_date: int = 0
    trade_source: Optional[str] = "native"
    is_small_sample: bool = False
    undated_executions: List[DataIssueExecution] = []

class CoreMetrics(BaseModel):
    net_r: Optional[float] = None
    winrate: Optional[float] = None  # Wins / (Wins + Losses) * 100
    be_rate: Optional[float] = None  # BE / Closed * 100
    expectancy: Optional[float] = None  # Sum(R) / Closed with R
    profit_factor: Optional[float] = None  # Gross Win / Gross Loss
    profit_factor_status: str = "normal"  # normal, infinite_zero_losses, zero_wins, no_data
    avg_win_r: Optional[float] = None
    avg_loss_r: Optional[float] = None
    avg_risk_pct: Optional[float] = None
    max_drawdown_r: Optional[float] = None  # Positive depth
    max_drawdown_formatted: Optional[str] = None  # -X.XXR
    best_execution_r: Optional[float] = None
    worst_execution_r: Optional[float] = None
    recovery_factor: Optional[float] = None  # Net R / Max Drawdown R
    win_streak: int = 0
    loss_streak: int = 0
    total_wins: int = 0
    total_losses: int = 0
    total_be: int = 0

class EdgeConcentration(BaseModel):
    eligible: bool = False
    top_5_pct_wins_share: Optional[float] = None
    top_trades_count: int = 0
    top_trades_sum_r: Optional[float] = None
    gross_profit_r: Optional[float] = None
    reason: Optional[str] = None
    interpretation: Optional[str] = None

class ProgressMetric(BaseModel):
    rolling_expectancy_20: Optional[float] = None
    trend: str = "insufficient_data"  # improving, deteriorating, neutral, insufficient_data

class AnalyticsOverviewResponse(BaseModel):
    sample_info: SampleInfo
    core_metrics: CoreMetrics
    edge_concentration: EdgeConcentration
    progress_metric: ProgressMetric

# Performance & Time Series
class EquityCurvePoint(BaseModel):
    index: int
    date: str
    time: Optional[str] = None
    realized_r: float
    cum_r: float
    drawdown_r: float
    idea_id: int
    execution_id: int
    date_source: Optional[str] = "exit_date"

class MaxDrawdownInfo(BaseModel):
    depth_r: float
    peak_cum_r: float
    trough_cum_r: float
    peak_date: Optional[str] = None
    trough_date: Optional[str] = None
    calculation_basis: Optional[str] = None
    eod_depth_r: Optional[float] = None

class RollingExpectancyPoint(BaseModel):
    index: int
    rolling_exp: float

class RDistribution(BaseModel):
    bins: List[str]
    counts: List[int]

class AnalyticsPerformanceResponse(BaseModel):
    sample_info: SampleInfo
    sorting_rule: str
    equity_curve: List[EquityCurvePoint]
    max_drawdown: Optional[MaxDrawdownInfo] = None
    rolling_expectancy_series: List[RollingExpectancyPoint]
    rolling_expectancy_series_10: List[RollingExpectancyPoint] = []
    rolling_expectancy_series_50: List[RollingExpectancyPoint] = []
    r_distribution: RDistribution

# Calendar Daily & Monthly
class DailyStats(BaseModel):
    net_r: float
    trades_count: int
    wins: int
    losses: int
    be: int
    status: str  # win, loss, be, no_trades
    idea_ids: List[int]
    has_fallback_dates: bool = False
    fallback_trades_count: int = 0

class MonthlySummary(BaseModel):
    net_r: float
    expectancy: Optional[float] = None
    winrate: Optional[float] = None
    total_closed: int
    be_count: int = 0

class AnalyticsCalendarResponse(BaseModel):
    sample_info: SampleInfo
    year: int
    month: int
    days: Dict[str, DailyStats]
    monthly_summary: MonthlySummary

# Breakdowns
class BreakdownItem(BaseModel):
    key: str
    label: str
    total_trades: int
    closed_trades: int
    net_r: float
    winrate: Optional[float] = None
    expectancy: Optional[float] = None
    profit_factor: Optional[float] = None
    avg_r: Optional[float] = None
    wins: int = 0
    losses: int = 0
    be: int = 0
    # Prop Challenge Profit Target Progress
    initial_balance: Optional[float] = None
    profit_target_pct: Optional[float] = None
    achieved_profit_pct: Optional[float] = None
    achieved_profit_amount: Optional[float] = None
    target_progress_pct: Optional[float] = None
    remaining_pct_points: Optional[float] = None
    target_status: Optional[str] = None

class DisciplineMatrixCell(BaseModel):
    discipline_status: str  # followed, deviated
    result_type: str  # Win, Lose, BE
    count: int
    net_r: float

class PlannedVsRealizedItem(BaseModel):
    execution_id: int
    instrument: str
    planned_rr: Optional[float] = None
    realized_r: float
    result: str

class SlBeComparison(BaseModel):
    total_sl_moved_to_be: int
    ended_in_be_0r: int
    ended_in_win: int
    ended_in_loss: int
    net_r: float

class DataCompletenessInfo(BaseModel):
    total_executions: int
    with_confirmed_time: int
    with_entry_time: int
    with_exit_time: int
    with_planned_rr: int
    with_management_tags: int
    with_entry_discipline: int
    with_management_discipline: int
    with_exit_discipline: int

class RecentVsPriorComparison(BaseModel):
    eligible: bool = False
    recent_20_net_r: Optional[float] = None
    recent_20_exp: Optional[float] = None
    recent_20_winrate: Optional[float] = None
    prior_20_net_r: Optional[float] = None
    prior_20_exp: Optional[float] = None
    prior_20_winrate: Optional[float] = None
    delta_exp: Optional[float] = None

class WindowBlockMetrics(BaseModel):
    sample_size: int = 0
    net_r: Optional[float] = None
    expectancy: Optional[float] = None
    winrate: Optional[float] = None
    profit_factor: Optional[float] = None
    wins: int = 0
    losses: int = 0
    be: int = 0

class WindowComparisonItem(BaseModel):
    window_size: int
    eligible: bool = False
    status: str = "insufficient_data"  # full, partial, insufficient_data
    status_message: str = ""
    recent: WindowBlockMetrics
    prior: WindowBlockMetrics
    delta_exp: Optional[float] = None
    delta_winrate: Optional[float] = None
    delta_profit_factor: Optional[float] = None
    delta_net_r: Optional[float] = None

class MistakeEvolutionItem(BaseModel):
    tag: str
    label_uk: str
    total_count: int
    prior_count: int
    recent_count: int
    prior_pct: float
    recent_pct: float
    delta_pp: float
    sample_size: int
    trend: str  # deteriorating, improving, unchanged

class DisciplineGroupPerformance(BaseModel):
    group_name: str  # followed, deviated
    label_uk: str
    count: int
    net_r: float
    winrate: Optional[float] = None
    expectancy: Optional[float] = None
    avg_r: Optional[float] = None
    wins: int = 0
    losses: int = 0
    be: int = 0

class DisciplinePhaseComparison(BaseModel):
    phase_key: str  # entry, management, exit
    phase_label_uk: str
    followed: DisciplineGroupPerformance
    deviated: DisciplineGroupPerformance
    unrated_count: int = 0
    total_count: int = 0
    adherence_pct: Optional[float] = None

class DisciplineVsPerformanceComparison(BaseModel):
    eligible: bool = False
    total_rated_count: int = 0
    total_unrated_count: int = 0
    is_small_sample: bool = True
    caveat_text: str = ""
    followed: DisciplineGroupPerformance
    deviated: DisciplineGroupPerformance
    phases: List[DisciplinePhaseComparison] = []

class AnalyticsBreakdownsResponse(BaseModel):
    sample_info: SampleInfo
    by_account: List[BreakdownItem]
    by_instrument: List[BreakdownItem]
    by_category: List[BreakdownItem]
    by_direction: List[BreakdownItem]
    by_session: List[BreakdownItem]
    by_weekday: List[BreakdownItem] = []
    by_entry_hour: List[BreakdownItem] = []
    by_strategy: List[BreakdownItem]
    by_factor: List[BreakdownItem]
    by_risk_tier: List[BreakdownItem] = []
    by_management_tag: List[BreakdownItem]
    by_month: List[BreakdownItem] = []
    discipline_matrix: List[DisciplineMatrixCell]
    discipline_matrix_management: List[DisciplineMatrixCell] = []
    discipline_matrix_exit: List[DisciplineMatrixCell] = []
    sl_be_comparison: Optional[SlBeComparison] = None
    planned_vs_realized: List[PlannedVsRealizedItem] = []
    recent_vs_prior: Optional[RecentVsPriorComparison] = None
    window_comparisons: Dict[str, WindowComparisonItem] = {}
    mistake_evolution: List[MistakeEvolutionItem] = []
    discipline_vs_performance: Optional[DisciplineVsPerformanceComparison] = None
    data_completeness: Optional[DataCompletenessInfo] = None
    unverified_time_count: int = 0
