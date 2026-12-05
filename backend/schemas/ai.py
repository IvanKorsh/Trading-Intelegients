from pydantic import BaseModel, Field, ConfigDict
from typing import Optional, List, Dict, Any
from datetime import datetime, timezone

class SourceReference(BaseModel):
    source_type: str  # idea, execution, block, delayed_review, metric
    id: Optional[int] = None
    identifier: str
    field: Optional[str] = None
    note: Optional[str] = None

class ReferencedEntity(BaseModel):
    entity_type: str  # idea, execution, strategy
    id: int
    title: str
    subtitle: Optional[str] = None

class TradeIntelligenceRequest(BaseModel):
    idea_id: int
    include_screenshots_analysis: bool = False
    language: str = "uk"

class TradeIntelligenceResponse(BaseModel):
    idea_id: int
    instrument: str
    strategy_name: Optional[str] = None
    analysis_status: str = "COMPLETED"  # COMPLETED, LIMITED, INSUFFICIENT_DATA, ERROR
    missing_data_reasons: List[str] = Field(default_factory=list)
    strategy_adherence: str  # high, moderate, low, violation, unrated
    strategy_adherence_explanation: str
    entry_quality_score: Optional[int] = Field(None, ge=1, le=5)
    entry_quality_assessment: str
    management_quality_score: Optional[int] = Field(None, ge=1, le=5)
    management_quality_assessment: str
    exit_quality_score: Optional[int] = Field(None, ge=1, le=5)
    exit_quality_assessment: str
    strengths: List[str] = Field(default_factory=list)
    process_violations: List[str] = Field(default_factory=list)
    actionable_steps: List[str] = Field(default_factory=list)
    facts: List[str] = Field(default_factory=list)
    hypotheses: List[str] = Field(default_factory=list)
    recommendations: List[str] = Field(default_factory=list)
    source_references: List[SourceReference] = Field(default_factory=list)
    requested_model: Optional[str] = None
    actual_model: Optional[str] = None
    is_fallback: bool = False
    fallback_reason: Optional[str] = None
    trade_source: Optional[str] = None
    language: str = "uk"
    tokens_used: int = 0
    estimated_cost_usd: float = 0.0
    provider: str
    model: str
    analyzed_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    model_config = ConfigDict(from_attributes=True)

class PerformanceIntelligenceRequest(BaseModel):
    account_id: Optional[int] = None
    strategy_id: Optional[int] = None
    instrument: Optional[str] = None
    direction: Optional[str] = None
    trading_session: Optional[str] = None
    trade_source: Optional[str] = "native"
    language: str = "uk"

class PerformanceIntelligenceResponse(BaseModel):
    sample_size: int
    small_sample_warning: bool
    confidence_level: str  # low, moderate, high
    analysis_summary: str
    strengths_summary: List[str] = Field(default_factory=list)
    discipline_patterns: List[str] = Field(default_factory=list)
    psychological_patterns: List[str] = Field(default_factory=list)
    recurring_errors: List[str] = Field(default_factory=list)
    key_risks: List[str] = Field(default_factory=list)
    actionable_recommendations: List[str] = Field(default_factory=list)
    source_metrics: Dict[str, Any] = Field(default_factory=dict)
    source_references: List[SourceReference] = Field(default_factory=list)
    sample_info: Dict[str, Any] = Field(default_factory=dict)
    trade_source: Optional[str] = "native"
    language: str = "uk"
    requested_model: Optional[str] = None
    actual_model: Optional[str] = None
    is_fallback: bool = False
    fallback_reason: Optional[str] = None
    tokens_used: int = 0
    estimated_cost_usd: float = 0.0
    provider: str
    model: str
    analyzed_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    model_config = ConfigDict(from_attributes=True)

class MentorChatMessage(BaseModel):
    role: str  # user, assistant, system
    content: str
    timestamp: Optional[str] = None

class MentorChatRequest(BaseModel):
    message: str
    history: List[MentorChatMessage] = Field(default_factory=list)
    idea_id: Optional[int] = None
    strategy_id: Optional[int] = None
    trade_source: Optional[str] = "native"
    language: str = "uk"

class MentorChatResponse(BaseModel):
    reply: str
    referenced_entities: List[ReferencedEntity] = Field(default_factory=list)
    suggested_followups: List[str] = Field(default_factory=list)
    language: str = "uk"
    tokens_used: int = 0
    estimated_cost_usd: float = 0.0
    provider: str
    model: str

class AIStatusResponse(BaseModel):
    provider: str
    model: str
    has_api_key: bool
    is_mock: bool
    ai_enabled: bool = True
    active_connection_id: Optional[str] = None
    total_requests: int
    total_tokens: int
    total_cost_usd: float
    budget_limit_usd: float

class AIConnectionCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    provider: str = Field(..., description="openai, anthropic, gemini, custom, mock")
    model: str = Field(..., min_length=1, max_length=100)
    fallback_model: Optional[str] = None
    base_url: Optional[str] = None
    api_key: Optional[str] = None
    is_active: bool = False

class AIConnectionUpdate(BaseModel):
    name: Optional[str] = None
    provider: Optional[str] = None
    model: Optional[str] = None
    fallback_model: Optional[str] = None
    base_url: Optional[str] = None
    api_key: Optional[str] = None
    is_active: Optional[bool] = None

class AIConnectionResponse(BaseModel):
    id: str
    name: str
    provider: str
    model: str
    fallback_model: Optional[str] = None
    base_url: str = ""
    is_active: bool
    has_api_key: bool
    masked_key: str = ""
    created_at: Optional[str] = None
    updated_at: Optional[str] = None

class AITestConnectionRequest(BaseModel):
    provider: str
    model: str
    api_key: Optional[str] = None
    base_url: Optional[str] = None
    connection_id: Optional[str] = None

class AITestConnectionResponse(BaseModel):
    status: str  # "ok" or "error"
    latency_ms: int = 0
    message: str

class AIGlobalSettings(BaseModel):
    ai_enabled: bool

class AIModelInfo(BaseModel):
    id: str
    name: str
    description: Optional[str] = None
    context_window: Optional[int] = None
    input_token_limit: Optional[int] = None
    output_token_limit: Optional[int] = None
    capabilities: List[str] = Field(default_factory=list)

class AIModelDiscoverRequest(BaseModel):
    provider: Optional[str] = None
    connection_id: Optional[str] = None
    api_key: Optional[str] = None
    base_url: Optional[str] = None

class AIModelDiscoverResponse(BaseModel):
    provider: str
    models: List[AIModelInfo] = Field(default_factory=list)
    count: int = 0

# --- Continuous Intelligence & Batch Schemas ---

class BehavioralPattern(BaseModel):
    name: str
    type: str  # confirmed_fact, hypothesis, observation
    recurrence_count: int
    sample_size: int
    evidence_idea_ids: List[int] = Field(default_factory=list)
    trend: str = "stable"  # improving, stable, worsening
    description: str

class RecurringError(BaseModel):
    title: str
    category: str  # entry, management, exit, risk
    occurrences: int = 1
    impact_r: Optional[float] = None
    recommendation: str

class RollingWindowMetrics(BaseModel):
    count: int = 0
    winrate: Optional[float] = None
    expectancy_r: Optional[float] = None
    net_r: Optional[float] = None
    profit_factor: Optional[float] = None
    plan_adherence_pct: Optional[float] = None
    be_rate: Optional[float] = None
    premature_be_rate: Optional[float] = None
    plan_compliant_be_rate: Optional[float] = None
    unknown_be_rate: Optional[float] = None
    avg_risk_pct: Optional[float] = None
    is_sample_sufficient: bool = True

class StrategyDisciplineComparison(BaseModel):
    strategy_id: int
    strategy_name: str
    trades_count: int
    winrate: Optional[float] = None
    expectancy_r: Optional[float] = None
    plan_adherence_pct: Optional[float] = None

class TrendComparison(BaseModel):
    total_closed_executions: int
    rolling_10: RollingWindowMetrics
    rolling_20: RollingWindowMetrics
    rolling_50: RollingWindowMetrics
    discipline_trajectory: str = "stable"  # improving, stable, declining
    strategy_breakdown: List[StrategyDisciplineComparison] = Field(default_factory=list)

class RunHistoryItem(BaseModel):
    run_id: str
    created_at: str
    provider: str
    model: str
    ideas_count: int
    executions_count: int
    tokens_used: int
    cost_usd: float
    status: str

class ContinuousProfileResponse(BaseModel):
    total_journal_trades: int = 0
    total_executions: int = 0
    total_trades_analyzed: int = 0
    total_executions_analyzed: int = 0
    pending_trades_count: int = 0
    up_to_date_count: int = 0
    last_updated_at: Optional[str] = None
    active_model: Optional[str] = None
    confidence_level: str = "none"  # low, moderate, high, none
    summary: str
    behavioral_patterns: List[BehavioralPattern] = Field(default_factory=list)
    recurring_errors: List[RecurringError] = Field(default_factory=list)
    positive_changes: List[str] = Field(default_factory=list)
    actionable_priorities: List[str] = Field(default_factory=list)
    trend_comparison: Optional[TrendComparison] = None
    runs_history: List[RunHistoryItem] = Field(default_factory=list)
    trade_source: Optional[str] = "native"
    analyzed_source: Optional[str] = None
    language: Optional[str] = "uk"
    is_small_sample: bool = False

class QueueItem(BaseModel):
    idea_id: int
    instrument: str
    title: str
    executions_count: int
    status: str  # NEW, MODIFIED, UP_TO_DATE
    last_analyzed_at: Optional[str] = None
    fingerprint: str

class ContinuousQueueResponse(BaseModel):
    total_journal_trades: int
    total_executions: int
    analyzed_trades_count: int
    up_to_date_count: int
    new_count: int
    modified_count: int
    pending_count: int
    estimated_tokens: int
    estimated_cost_usd: float
    cost_disclaimer: str
    queue: List[QueueItem] = Field(default_factory=list)
    trade_source: Optional[str] = "native"
    is_small_sample: bool = False

class BatchAnalysisRequest(BaseModel):
    batch_size: int = Field(default=10, ge=1, le=50)
    max_trades: Optional[int] = Field(default=None, ge=1, le=100)
    user_confirmed_cost: bool = True
    trade_source: Optional[str] = "native"
    language: str = "uk"

class BatchAnalysisResponse(BaseModel):
    status: str  # completed, no_new_trades, error
    run_id: Optional[str] = None
    message: Optional[str] = None
    processed_count: int = 0
    executions_count: int = 0
    tokens_used: int = 0
    cost_usd: float = 0.0
    remaining_queue_count: int = 0
    model: Optional[str] = None
    profile_summary: Optional[str] = None
    trade_source: Optional[str] = "native"
    language: str = "uk"

class QuickModelSwitchRequest(BaseModel):
    model: str

class QuickModelSwitchResponse(BaseModel):
    status: str
    provider: str
    previous_model: str
    active_model: str
    message: str

class AITranslateRequest(BaseModel):
    content_type: str  # continuous_profile, trade_intelligence, performance_intelligence
    content_id: Optional[str] = "profile"
    target_language: str = "uk"  # uk or en

class AITranslateResponse(BaseModel):
    content_type: str
    content_id: str
    target_language: str
    translated_data: Dict[str, Any]
    from_cache: bool = False

