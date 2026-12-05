from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.schemas.analytics import (
    AnalyticsOverviewResponse,
    AnalyticsPerformanceResponse,
    AnalyticsCalendarResponse,
    AnalyticsBreakdownsResponse,
)
from backend.services.analytics_service import (
    get_analytics_overview,
    get_analytics_performance,
    get_analytics_calendar,
    get_analytics_breakdowns,
)

router = APIRouter(prefix="/analytics", tags=["analytics"])

@router.get("/overview", response_model=AnalyticsOverviewResponse)
def get_overview(
    account_id: Optional[int] = Query(None, description="Account filter"),
    instrument: Optional[str] = Query(None, description="Symbol filter"),
    strategy_id: Optional[int] = Query(None, description="Strategy filter"),
    factor_id: Optional[int] = Query(None, description="Setup factor filter"),
    direction: Optional[str] = Query(None, description="Direction (Long/Short)"),
    trading_session: Optional[str] = Query(None, description="Session filter"),
    start_date: Optional[date] = Query(None, description="Filter date from"),
    end_date: Optional[date] = Query(None, description="Filter date to"),
    date_mode: str = Query("exit", description="'exit' or 'entry' date mode"),
    idea_aggregation: str = Query("primary", description="'primary' or 'mean' idea R aggregation"),
    trade_source: str = Query("native", description="Trade source filter: 'native', 'all', or 'imported'"),
    db: Session = Depends(get_db),
):
    """
    Returns high-level deterministic financial metrics, sample info, edge concentration, and streaks.
    """
    return get_analytics_overview(
        db,
        account_id=account_id,
        instrument=instrument,
        strategy_id=strategy_id,
        factor_id=factor_id,
        direction=direction,
        trading_session=trading_session,
        start_date=start_date,
        end_date=end_date,
        date_mode=date_mode,
        idea_aggregation=idea_aggregation,
        trade_source=trade_source,
    )


@router.get("/performance", response_model=AnalyticsPerformanceResponse)
def get_performance(
    account_id: Optional[int] = Query(None, description="Account filter"),
    instrument: Optional[str] = Query(None, description="Symbol filter"),
    strategy_id: Optional[int] = Query(None, description="Strategy filter"),
    factor_id: Optional[int] = Query(None, description="Setup factor filter"),
    direction: Optional[str] = Query(None, description="Direction (Long/Short)"),
    trading_session: Optional[str] = Query(None, description="Session filter"),
    start_date: Optional[date] = Query(None, description="Filter date from"),
    end_date: Optional[date] = Query(None, description="Filter date to"),
    date_mode: str = Query("exit", description="'exit' or 'entry' date mode"),
    idea_aggregation: str = Query("primary", description="'primary' or 'mean' idea R aggregation"),
    trade_source: str = Query("native", description="Trade source filter: 'native', 'all', or 'imported'"),
    db: Session = Depends(get_db),
):
    """
    Returns chronological timeseries: Equity Curve, Max Drawdown trough/peak, Rolling Expectancy, and R distribution.
    """
    return get_analytics_performance(
        db,
        account_id=account_id,
        instrument=instrument,
        strategy_id=strategy_id,
        factor_id=factor_id,
        direction=direction,
        trading_session=trading_session,
        start_date=start_date,
        end_date=end_date,
        date_mode=date_mode,
        idea_aggregation=idea_aggregation,
        trade_source=trade_source,
    )


@router.get("/calendar/daily", response_model=AnalyticsCalendarResponse)
def get_calendar(
    year: int = Query(..., description="Target year, e.g. 2026"),
    month: int = Query(..., description="Target month, 1-12"),
    account_id: Optional[int] = Query(None, description="Account filter"),
    instrument: Optional[str] = Query(None, description="Symbol filter"),
    strategy_id: Optional[int] = Query(None, description="Strategy filter"),
    factor_id: Optional[int] = Query(None, description="Setup factor filter"),
    direction: Optional[str] = Query(None, description="Direction (Long/Short)"),
    trading_session: Optional[str] = Query(None, description="Session filter"),
    start_date: Optional[date] = Query(None, description="Filter date from"),
    end_date: Optional[date] = Query(None, description="Filter date to"),
    trade_source: str = Query("native", description="Trade source filter: 'native', 'all', or 'imported'"),
    db: Session = Depends(get_db),
):
    """
    Returns daily calendar results and monthly summary strictly by exit_date.
    Days without trades are marked as 'no_trades'.
    """
    return get_analytics_calendar(
        db,
        year=year,
        month=month,
        account_id=account_id,
        instrument=instrument,
        strategy_id=strategy_id,
        factor_id=factor_id,
        direction=direction,
        trading_session=trading_session,
        start_date=start_date,
        end_date=end_date,
        date_mode="exit",
        trade_source=trade_source,
    )


@router.get("/breakdowns", response_model=AnalyticsBreakdownsResponse)
def get_breakdowns(
    account_id: Optional[int] = Query(None, description="Account filter"),
    instrument: Optional[str] = Query(None, description="Symbol filter"),
    strategy_id: Optional[int] = Query(None, description="Strategy filter"),
    factor_id: Optional[int] = Query(None, description="Setup factor filter"),
    direction: Optional[str] = Query(None, description="Direction (Long/Short)"),
    trading_session: Optional[str] = Query(None, description="Session filter"),
    start_date: Optional[date] = Query(None, description="Filter date from"),
    end_date: Optional[date] = Query(None, description="Filter date to"),
    date_mode: str = Query("exit", description="'exit' or 'entry' date mode"),
    trade_source: str = Query("native", description="Trade source filter: 'native', 'all', or 'imported'"),
    db: Session = Depends(get_db),
):
    """
    Returns multi-dimensional slices: Accounts, Assets, Categories, Sessions, Strategies, Factors, Tags, and Discipline Matrix.
    """
    return get_analytics_breakdowns(
        db,
        account_id=account_id,
        instrument=instrument,
        strategy_id=strategy_id,
        factor_id=factor_id,
        direction=direction,
        trading_session=trading_session,
        start_date=start_date,
        end_date=end_date,
        date_mode=date_mode,
        trade_source=trade_source,
    )
