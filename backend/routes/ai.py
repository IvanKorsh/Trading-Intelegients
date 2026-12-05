from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from typing import Dict, Any, List, Optional

from backend.database import get_db
from backend.config import settings
from backend.schemas.ai import (
    AIStatusResponse,
    TradeIntelligenceRequest,
    TradeIntelligenceResponse,
    PerformanceIntelligenceRequest,
    PerformanceIntelligenceResponse,
    MentorChatRequest,
    MentorChatResponse,
    AIConnectionCreate,
    AIConnectionUpdate,
    AIConnectionResponse,
    AITestConnectionRequest,
    AITestConnectionResponse,
    AIGlobalSettings,
    AIModelDiscoverRequest,
    AIModelDiscoverResponse,
    ContinuousProfileResponse,
    ContinuousQueueResponse,
    BatchAnalysisRequest,
    BatchAnalysisResponse,
    QuickModelSwitchRequest,
    QuickModelSwitchResponse,
    AITranslateRequest,
    AITranslateResponse,
)
from backend.ai.adapter import ai_adapter, global_usage_tracker
from backend.ai.trade_intelligence import analyze_trade_idea
from backend.ai.performance_intelligence import analyze_performance_dataset
from backend.ai.mentor import chat_with_mentor
from backend.services.ai_connections_service import (
    list_connections,
    get_connection,
    get_active_connection,
    create_connection,
    update_connection,
    delete_connection,
    activate_connection,
    get_global_settings,
    update_global_settings,
)
from backend.services.ai_secrets import get_api_key
from backend.services.continuous_intelligence_service import (
    get_continuous_profile,
    get_batch_analysis_queue,
    run_batch_analysis,
    set_deep_dive_cache,
    get_deep_dive_cache,
    translate_ai_report,
)

router = APIRouter(prefix="/ai", tags=["AI Intelligence"])

@router.get("/status", response_model=AIStatusResponse)
def get_ai_status():
    stats = global_usage_tracker.get_stats()
    active_conn = get_active_connection()
    ai_settings = get_global_settings()

    active_id = active_conn.get("id") if active_conn else None
    provider = ai_adapter.provider
    model = ai_adapter.model
    has_key = bool(ai_adapter.api_key and ai_adapter.api_key.strip())
    is_mock = (provider == "mock" or not has_key)

    return AIStatusResponse(
        provider=provider,
        model=model,
        has_api_key=has_key,
        is_mock=is_mock,
        ai_enabled=ai_settings.get("ai_enabled", True),
        active_connection_id=active_id,
        total_requests=stats["total_requests"],
        total_tokens=stats["total_tokens"],
        total_cost_usd=stats["total_cost_usd"],
        budget_limit_usd=stats["budget_limit_usd"],
    )

# --- AI Connections CRUD & Operations ---

@router.get("/connections", response_model=List[AIConnectionResponse])
def get_ai_connections():
    return list_connections()

@router.post("/connections", response_model=AIConnectionResponse, status_code=201)
def add_ai_connection(payload: AIConnectionCreate):
    return create_connection(
        name=payload.name,
        provider=payload.provider,
        model=payload.model,
        fallback_model=payload.fallback_model,
        base_url=payload.base_url,
        api_key=payload.api_key,
        is_active=payload.is_active,
    )

@router.put("/connections/{connection_id}", response_model=AIConnectionResponse)
def modify_ai_connection(connection_id: str, payload: AIConnectionUpdate):
    conn = update_connection(
        conn_id=connection_id,
        name=payload.name,
        provider=payload.provider,
        model=payload.model,
        fallback_model=payload.fallback_model,
        base_url=payload.base_url,
        api_key=payload.api_key,
        is_active=payload.is_active,
    )
    if not conn:
        raise HTTPException(status_code=404, detail="AI connection not found")
    return conn

@router.delete("/connections/{connection_id}")
def remove_ai_connection(connection_id: str):
    success = delete_connection(connection_id)
    if not success:
        raise HTTPException(status_code=404, detail="AI connection not found")
    return {"ok": True, "deleted_id": connection_id}

@router.post("/connections/{connection_id}/activate", response_model=AIConnectionResponse)
def set_active_ai_connection(connection_id: str):
    conn = activate_connection(connection_id)
    if not conn:
        raise HTTPException(status_code=404, detail="AI connection not found")
    return conn

@router.post("/connections/test", response_model=AITestConnectionResponse)
def test_ai_connection(payload: AITestConnectionRequest):
    # If connection_id is given and api_key is omitted, fetch stored secret
    api_key_to_use = payload.api_key
    if not api_key_to_use and payload.connection_id:
        api_key_to_use = get_api_key(payload.connection_id)

    res = ai_adapter.test_connection(
        provider=payload.provider,
        model=payload.model,
        api_key=api_key_to_use,
        base_url=payload.base_url
    )
    return AITestConnectionResponse(**res)

@router.get("/models", response_model=AIModelDiscoverResponse)
def get_active_provider_models():
    """
    Dynamically queries available models from the active AI provider.
    """
    return ai_adapter.discover_models()

@router.post("/models/discover", response_model=AIModelDiscoverResponse)
def discover_provider_models(payload: AIModelDiscoverRequest):
    """
    Dynamically queries available models for a specific or active AI provider.
    Resolves stored API keys safely if connection_id is provided without api_key.
    """
    return ai_adapter.discover_models(
        provider=payload.provider,
        api_key=payload.api_key,
        base_url=payload.base_url,
        connection_id=payload.connection_id
    )

# --- Global AI Settings ---

@router.get("/settings", response_model=AIGlobalSettings)
def get_ai_settings_endpoint():
    return get_global_settings()

@router.post("/settings", response_model=AIGlobalSettings)
def update_ai_settings_endpoint(payload: AIGlobalSettings):
    return update_global_settings(payload.ai_enabled)

# --- Continuous Trading Intelligence Endpoints ---

@router.get("/continuous/profile", response_model=ContinuousProfileResponse)
def get_continuous_profile_endpoint(
    trade_source: str = Query("native", description="Trade source: 'native', 'all', or 'imported'"),
    db: Session = Depends(get_db)
):
    """
    Returns the persistent cumulative Continuous Trading Intelligence Profile,
    updated with current rolling trends (Last 10/20/50), discipline adherence,
    confirmed behavioral patterns, and actionable priorities for the scoped source.
    """
    return get_continuous_profile(db, trade_source=trade_source)

@router.get("/continuous/queue", response_model=ContinuousQueueResponse)
def get_continuous_queue_endpoint(
    trade_source: str = Query("native", description="Trade source: 'native', 'all', or 'imported'"),
    db: Session = Depends(get_db)
):
    """
    Scans journal trades against stored SHA-256 fingerprints for the scoped source.
    Returns queue of new, modified (stale), and up-to-date trades with token estimates.
    """
    return get_batch_analysis_queue(db, trade_source=trade_source)

@router.post("/continuous/batch", response_model=BatchAnalysisResponse)
def run_batch_analysis_endpoint(
    req: BatchAnalysisRequest,
    db: Session = Depends(get_db)
):
    """
    Executes incremental batch analysis of new and modified trades for the scoped trade source.
    Saves chunk results atomically to profile.
    """
    return run_batch_analysis(
        db=db,
        batch_size=req.batch_size,
        max_trades=req.max_trades,
        trade_source=req.trade_source or "native",
        language=req.language or "uk"
    )

@router.post("/translate", response_model=AITranslateResponse)
def translate_ai_content_endpoint(
    payload: AITranslateRequest,
    db: Session = Depends(get_db)
):
    """
    Translates saved AI reports or cumulative profile on demand to target language ('uk' or 'en').
    Strictly preserves raw database records, numerical metrics, and underlying analysis.
    """
    res = translate_ai_report(
        db=db,
        content_type=payload.content_type,
        content_id=payload.content_id or "profile",
        target_language=payload.target_language or "uk"
    )
    return AITranslateResponse(
        content_type=payload.content_type,
        content_id=payload.content_id or "profile",
        target_language=payload.target_language or "uk",
        translated_data=res["translated_data"],
        from_cache=res.get("from_cache", False)
    )

@router.post("/models/quick-switch", response_model=QuickModelSwitchResponse)
def quick_switch_model_endpoint(payload: QuickModelSwitchRequest):
    """
    Quickly changes the active model without losing profile memory or requiring full re-configuration.
    """
    active_conn = get_active_connection()
    prev_model = ai_adapter.active_model
    new_model = payload.model.strip()

    if active_conn:
        update_connection(
            conn_id=active_conn["id"],
            name=active_conn["name"],
            provider=active_conn["provider"],
            model=new_model,
            base_url=active_conn.get("base_url") or "",
            is_active=True
        )
    else:
        # If no connection saved, update adapter directly
        ai_adapter.set_active_provider(
            provider=ai_adapter.active_provider,
            model=new_model,
            api_key=ai_adapter.api_key,
            base_url=ai_adapter.base_url
        )

    return QuickModelSwitchResponse(
        status="ok",
        provider=ai_adapter.active_provider,
        previous_model=prev_model,
        active_model=new_model,
        message=f"Модель успішно змінено на {new_model}"
    )

# --- Core AI Intelligence Endpoints ---

@router.post("/trade-intelligence", response_model=TradeIntelligenceResponse)
def get_trade_intelligence(
    req: TradeIntelligenceRequest,
    db: Session = Depends(get_db)
):
    res = analyze_trade_idea(db, req.idea_id, req.include_screenshots_analysis, language=req.language or "uk")
    # Only cache authentic AI analyses, NEVER cache mock results as real AI intelligence!
    if res.provider != "mock" and not getattr(res, "is_fallback", False):
        set_deep_dive_cache(req.idea_id, res.model_dump(mode="json"), trade_source=res.trade_source)
    return res

@router.get("/trade-intelligence/cached/{idea_id}", response_model=Optional[TradeIntelligenceResponse])
def get_cached_trade_intelligence(
    idea_id: int,
    trade_source: Optional[str] = Query(None, description="Expected trade source scope: 'native', 'all', or 'imported'")
):
    cached = get_deep_dive_cache(idea_id, expected_source=trade_source)
    if cached and cached.get("provider") != "mock":
        return TradeIntelligenceResponse(**cached)
    return None

@router.post("/performance-intelligence", response_model=PerformanceIntelligenceResponse)
def get_performance_intelligence(
    req: PerformanceIntelligenceRequest,
    db: Session = Depends(get_db)
):
    return analyze_performance_dataset(db, req)

@router.post("/mentor/chat", response_model=MentorChatResponse)
def post_mentor_chat(
    req: MentorChatRequest,
    db: Session = Depends(get_db)
):
    return chat_with_mentor(db, req)
