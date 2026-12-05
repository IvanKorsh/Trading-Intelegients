"""
Market & Visual Position Tool Router (/api/sandbox & /api/v1/sandbox)
Provides:
- Active instruments catalog
- Historical & live OHLCV candlestick data with local SQLite caching (market_cache.db)
- 2-Hour Post-Exit Audit calculation & persistence in Execution records
- Persistent user market settings (Twelve Data API key)
- Aggregated 2-Hour Post-Exit Audit statistics (Bad BE vs Good BE, Stop Hunt vs Valid Stop)
"""

import json
from fastapi import APIRouter, Query, HTTPException, Depends
from pydantic import BaseModel
from typing import Optional, Dict, Any, List
from sqlalchemy.orm import Session, joinedload

from backend.database import get_db
from backend.models.catalogs import Instrument
from backend.models.trade import Execution, TradingIdea
from backend.services.market_data_service import (
    get_market_klines,
    audit_post_exit_behavior,
    load_user_settings,
    save_user_settings,
)

router = APIRouter(prefix="/sandbox", tags=["Market & Visual Position Tool"])


@router.get("/instruments")
def get_sandbox_instruments(db: Session = Depends(get_db)):
    """
    Returns active instruments configured by the user in the database.
    """
    items = (
        db.query(Instrument)
        .filter(Instrument.is_active == True)
        .order_by(Instrument.is_favorite.desc(), Instrument.symbol.asc())
        .all()
    )
    return [
        {
            "id": i.id,
            "symbol": i.symbol,
            "display_name": i.display_name or i.symbol,
            "category": i.category,
            "is_favorite": i.is_favorite,
        }
        for i in items
    ]


class MarketSettingsPayload(BaseModel):
    twelvedata_api_key: Optional[str] = None


@router.get("/settings")
def get_market_settings():
    """
    Returns persisted market settings (e.g. Twelve Data API key) stored in data/user_settings.json.
    """
    s = load_user_settings()
    key = s.get("twelvedata_api_key", "")
    return {
        "twelvedata_api_key": key,
        "has_key": bool(key and str(key).strip()),
    }


@router.post("/settings")
def update_market_settings(payload: MarketSettingsPayload):
    """
    Persists Twelve Data API key in data/user_settings.json so it survives desktop rebuilds.
    """
    clean_key = (payload.twelvedata_api_key or "").strip()
    saved = save_user_settings({"twelvedata_api_key": clean_key})
    return {
        "status": "success",
        "twelvedata_api_key": saved.get("twelvedata_api_key", ""),
        "has_key": bool(clean_key),
    }


@router.get("/klines", response_model=Dict[str, Any])
def get_sandbox_klines(
    symbol: str = Query("BTCUSDT", description="Ticker symbol (e.g. BTCUSDT, EUR/USD, NQ)"),
    timeframe: str = Query("1h", description="Candle timeframe: 1m, 5m, 15m, 1h, 4h, 1d"),
    api_key: Optional[str] = Query(None, description="Optional Twelve Data API key for Forex/Indices"),
    limit: int = Query(500, ge=1, le=1000, description="Max candles to return"),
    target_date: Optional[str] = Query(None, description="Optional trade entry date YYYY-MM-DD for historical window"),
    target_time: Optional[str] = Query(None, description="Optional trade entry time HH:MM for historical window"),
    force_refresh: bool = Query(False, description="Bypass local SQLite cache"),
):
    """
    Returns standardized OHLCV candles for lightweight-charts visualization.
    Automatically centers around historical trade date when target_date is in the past,
    and caches candles locally in data/market_cache.db.
    """
    try:
        data = get_market_klines(
            symbol=symbol,
            timeframe=timeframe,
            api_key=api_key,
            limit=limit,
            target_date=target_date,
            target_time=target_time,
            force_refresh=force_refresh,
        )
        if "candles" in data and "data" not in data:
            data["data"] = data["candles"]
        return data
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Market data fetch failed: {str(e)}")


@router.get("/post-exit-audit")
def get_post_exit_audit(
    symbol: str = Query("BTCUSDT", description="Ticker symbol"),
    direction: str = Query("Long", description="Long or Short"),
    entry_price: Optional[float] = Query(None, description="Entry price"),
    sl_price: Optional[float] = Query(None, description="Stop Loss price"),
    tp_price: Optional[float] = Query(None, description="Take Profit price"),
    exit_date: Optional[str] = Query(None, description="Exit date YYYY-MM-DD"),
    exit_time: Optional[str] = Query(None, description="Exit time HH:MM"),
    planned_rr: Optional[float] = Query(None, description="Planned RR"),
    result: Optional[str] = Query(None, description="BE or Loss"),
    exit_reason: Optional[str] = Query(None, description="Exit reason"),
    api_key: Optional[str] = Query(None, description="Twelve Data API Key"),
):
    """
    Evaluates market price action for 2 hours immediately following position exit.
    Detects Bad BE (premature breakeven) and Stop Hunt / incorrect entries.
    """
    try:
        return audit_post_exit_behavior(
            symbol=symbol,
            direction=direction,
            entry_price=entry_price,
            sl_price=sl_price,
            tp_price=tp_price,
            exit_date=exit_date,
            exit_time=exit_time,
            planned_rr=planned_rr,
            result=result,
            exit_reason=exit_reason,
            api_key=api_key,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Post-exit audit failed: {str(e)}")


class SaveExecutionAuditRequest(BaseModel):
    execution_id: int
    entry_price: Optional[float] = None
    sl_price: Optional[float] = None
    tp_price: Optional[float] = None
    audit_json: Optional[str] = None


@router.post("/save-execution-audit")
def save_execution_audit(payload: SaveExecutionAuditRequest, db: Session = Depends(get_db)):
    """
    Persists Entry/SL/TP price levels and cached 2-hour post-exit audit JSON directly to an execution.
    Once saved, future trade opens load the audit and price levels instantly from the database.
    """
    ex = db.query(Execution).filter(Execution.id == payload.execution_id).first()
    if not ex:
        raise HTTPException(status_code=404, detail=f"Execution #{payload.execution_id} not found")
    if payload.entry_price is not None:
        ex.entry_price = payload.entry_price
    if payload.sl_price is not None:
        ex.sl_price = payload.sl_price
    if payload.tp_price is not None:
        ex.tp_price = payload.tp_price
    if payload.audit_json is not None:
        ex.post_exit_audit_json = payload.audit_json
    db.commit()
    db.refresh(ex)
    return {
        "status": "success",
        "execution_id": ex.id,
        "entry_price": ex.entry_price,
        "sl_price": ex.sl_price,
        "tp_price": ex.tp_price,
        "has_audit": bool(ex.post_exit_audit_json),
    }


@router.get("/audit-summary")
def get_post_exit_audit_summary(
    account_id: Optional[int] = Query(None, description="Optional account filter"),
    instrument: Optional[str] = Query(None, description="Optional instrument filter"),
    db: Session = Depends(get_db),
):
    """
    Aggregates all saved 2-hour post-exit audits across executions to provide global
    metrics on Bad BEs, Good BEs, Stop Hunts (tight stops / early entries), and Valid Stops.
    """
    query = (
        db.query(Execution)
        .options(joinedload(Execution.idea), joinedload(Execution.account))
        .filter(Execution.post_exit_audit_json.isnot(None))
        .filter(Execution.post_exit_audit_json != "")
    )
    if account_id is not None:
        query = query.filter(Execution.account_id == account_id)

    executions = query.order_by(Execution.entry_date.desc(), Execution.id.desc()).all()

    bad_be_count = 0
    good_be_count = 0
    neutral_be_count = 0
    stop_hunt_count = 0
    valid_stop_count = 0
    normal_loss_count = 0
    standard_count = 0
    missed_r_from_bad_be = 0.0
    missed_r_from_stop_hunt = 0.0
    saved_r_from_good_be = 0.0

    items = []

    for ex in executions:
        sym = ex.idea.instrument if ex.idea else "UNKNOWN"
        if instrument and instrument != "All" and sym.upper() != instrument.upper():
            continue

        try:
            audit = json.loads(ex.post_exit_audit_json)
        except Exception:
            continue

        if not isinstance(audit, dict) or audit.get("status") != "success":
            continue

        cls = audit.get("classification", "STANDARD_EXECUTION")
        fav_r = float(audit.get("favorable_r") or 0.0)
        adv_r = float(audit.get("adverse_r") or 0.0)

        if cls == "BAD_BE":
            bad_be_count += 1
            missed_r_from_bad_be += fav_r
        elif cls == "GOOD_BE":
            good_be_count += 1
            saved_r_from_good_be += min(adv_r, 1.0)
        elif cls == "NEUTRAL_BE":
            neutral_be_count += 1
        elif cls == "STOP_HUNT":
            stop_hunt_count += 1
            missed_r_from_stop_hunt += fav_r
        elif cls == "VALID_STOP":
            valid_stop_count += 1
        elif cls == "NORMAL_LOSS":
            normal_loss_count += 1
        else:
            standard_count += 1

        items.append({
            "execution_id": ex.id,
            "idea_id": ex.idea_id,
            "symbol": sym,
            "account_name": ex.account.name if ex.account else f"Account #{ex.account_id}",
            "direction": ex.direction,
            "entry_date": str(ex.entry_date),
            "entry_time": ex.entry_time,
            "exit_date": str(ex.exit_date) if ex.exit_date else None,
            "exit_time": ex.exit_time,
            "result": ex.result,
            "exit_reason": ex.exit_reason,
            "entry_price": ex.entry_price,
            "sl_price": ex.sl_price,
            "tp_price": ex.tp_price,
            "classification": cls,
            "status_level": audit.get("status_level", "info"),
            "badge_text": audit.get("badge_text", ""),
            "headline": audit.get("headline", ""),
            "recommendation": audit.get("recommendation", ""),
            "favorable_r": fav_r,
            "adverse_r": adv_r,
        })

    total_audited = len(items)
    total_be_audited = bad_be_count + good_be_count + neutral_be_count
    total_sl_audited = stop_hunt_count + valid_stop_count + normal_loss_count

    be_efficiency_pct = (
        round(((good_be_count + neutral_be_count) / total_be_audited) * 100, 1)
        if total_be_audited > 0
        else 100.0
    )
    sl_accuracy_pct = (
        round(((valid_stop_count + normal_loss_count) / total_sl_audited) * 100, 1)
        if total_sl_audited > 0
        else 100.0
    )

    return {
        "total_audited": total_audited,
        "bad_be_count": bad_be_count,
        "good_be_count": good_be_count,
        "neutral_be_count": neutral_be_count,
        "stop_hunt_count": stop_hunt_count,
        "valid_stop_count": valid_stop_count,
        "normal_loss_count": normal_loss_count,
        "standard_count": standard_count,
        "missed_r_from_bad_be": round(missed_r_from_bad_be, 2),
        "missed_r_from_stop_hunt": round(missed_r_from_stop_hunt, 2),
        "saved_r_from_good_be": round(saved_r_from_good_be, 2),
        "be_efficiency_pct": be_efficiency_pct,
        "sl_accuracy_pct": sl_accuracy_pct,
        "items": items[:30],
    }
