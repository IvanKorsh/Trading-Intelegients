from datetime import datetime, timezone, timedelta
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, Query, Path, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.services.post_exit_service import (
    get_post_exit_candidates,
    run_post_exit_for_execution,
)
from backend.services.post_exit.provider import Candle
from backend.services.post_exit.analyzer import (
    PostExitAnalysisInput,
    analyze_post_exit,
    MarketDataResult,
)

router = APIRouter(prefix="/post-exit", tags=["post-exit"])


class RunPostExitRequest(BaseModel):
    entry_price: Optional[float] = None
    initial_sl: Optional[float] = None
    planned_tp: Optional[float] = None
    actual_exit_price: Optional[float] = None
    exit_price: Optional[float] = None  # Alias for actual_exit_price
    exit_date: Optional[str] = None     # YYYY-MM-DD
    exit_time: Optional[str] = None     # HH:MM or HH:MM:SS


@router.get("/candidates")
def list_candidates(db: Session = Depends(get_db)):
    """
    Returns candidate Native BTCUSDT executions and their Post-Exit status.
    Strictly read-only; does not alter trade records.
    """
    return get_post_exit_candidates(db)


@router.get("/demo-preview")
def get_demo_preview():
    """
    Returns a deterministic demonstration post-exit analysis on BTCUSDT (BE scenario where TP was reached)
    for interactive preview of Lightweight Charts and metrics.
    Flagged explicitly with is_demo = True and never persisted to the database.
    """
    base_time = datetime(2026, 10, 26, 10, 0, 0, tzinfo=timezone.utc)
    entry_price = 68000.0
    initial_sl = 67500.0   # risk = 500
    planned_tp = 69000.0   # 2R = 69000
    exit_price = 68000.0   # BE exit

    candles: List[Candle] = []
    # 30 mins before exit (9:30 to 10:00) + 240 full post-exit candles (10:01 to 14:00)
    cur_p = 68000.0
    for i in range(-30, 241):
        c_dt = base_time + timedelta(minutes=i)
        ts = int(c_dt.timestamp())
        if i <= 0:
            # pre-exit
            p_open = cur_p
            p_high = p_open + 25.0
            p_low = p_open - 20.0
            p_close = p_open + 5.0
            cur_p = p_close
        elif i < 40:
            # after BE exit: price consolidates near 68000-68100
            p_open = cur_p
            p_high = p_open + 30.0
            p_low = p_open - 25.0
            p_close = p_open + 10.0
            cur_p = p_close
        elif i < 90:
            # bullish expansion reaching TP (69000) and peak (69200) -> +2.4R from entry
            p_open = cur_p
            p_high = p_open + 60.0
            p_low = p_open - 15.0
            p_close = p_open + 40.0
            cur_p = min(p_close, 69200.0)
        else:
            # consolidation around 68900 (+1.8R)
            p_open = cur_p
            p_high = p_open + 20.0
            p_low = p_open - 30.0
            p_close = p_open - 10.0
            cur_p = max(p_close, 68700.0)

        candles.append(
            Candle(
                time=ts,
                open=round(p_open, 2),
                high=round(p_high, 2),
                low=round(p_low, 2),
                close=round(p_close, 2),
                volume=12.5
            )
        )

    market_res = MarketDataResult(
        candles=candles,
        provider="binance_spot",
        symbol="BTCUSDT",
        interval="1m",
        is_complete=True,
        gaps_detected=0
    )

    analysis_input = PostExitAnalysisInput(
        execution_id=0,
        symbol="BTCUSDT",
        direction="Long",
        entry_price=entry_price,
        initial_sl=initial_sl,
        planned_tp=planned_tp,
        planned_rr=2.0,
        actual_exit_price=exit_price,
        exit_datetime_utc=base_time,
        exit_reason="Break-even Stop"
    )

    res = analyze_post_exit(analysis_input, market_res)
    res_dict = res.model_dump()
    res_dict["candles"] = [c.model_dump() for c in candles]
    res_dict["account_name"] = "Demo Mode (FTMO)"
    res_dict["exit_reason"] = "Break-even Stop"
    res_dict["realized_r"] = 0.0
    res_dict["provider_label"] = "Binance Spot · BTCUSDT · 1m"
    res_dict["is_demo"] = True
    return res_dict


@router.get("/{execution_id}")
def get_post_exit_detail(
    execution_id: int = Path(...),
    db: Session = Depends(get_db)
):
    """
    Returns post-exit review and 1m candles for an execution.
    """
    try:
        return run_post_exit_for_execution(db, execution_id)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/{execution_id}/run")
def run_post_exit(
    payload: RunPostExitRequest,
    execution_id: int = Path(...),
    db: Session = Depends(get_db)
):
    """
    Runs or re-runs 4h analysis for the given execution with entry/sl parameters.
    Supports on-demand parameter testing without modifying execution records.
    """
    try:
        act_exit_p = payload.actual_exit_price if payload.actual_exit_price is not None else payload.exit_price
        return run_post_exit_for_execution(
            db,
            execution_id,
            entry_price=payload.entry_price,
            initial_sl=payload.initial_sl,
            planned_tp=payload.planned_tp,
            actual_exit_price=act_exit_p,
            custom_exit_date=payload.exit_date,
            custom_exit_time=payload.exit_time
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
