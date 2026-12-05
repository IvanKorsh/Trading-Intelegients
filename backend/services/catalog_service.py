import json
from typing import List, Optional, Tuple
from datetime import datetime
from sqlalchemy.orm import Session
from sqlalchemy import func

from backend.models.catalogs import Instrument, Strategy, SetupFactor
from backend.models.trade import TradingIdea
from backend.services.calculation_service import categorize_instrument
from backend.schemas.catalogs import (
    InstrumentCreate, InstrumentUpdate,
    StrategyCreate, StrategyUpdate,
    SetupFactorCreate, SetupFactorUpdate
)

# --- Instruments Service ---

def list_instruments(
    db: Session,
    favorite_only: bool = False,
    active_only: Optional[bool] = None
) -> List[Instrument]:
    query = db.query(Instrument)
    if favorite_only:
        query = query.filter(Instrument.is_favorite == True)
    if active_only is not None:
        query = query.filter(Instrument.is_active == active_only)
    return query.order_by(Instrument.is_favorite.desc(), Instrument.last_used_at.desc(), Instrument.symbol.asc()).all()

def ensure_instrument_exists(db: Session, symbol: str, category: Optional[str] = None) -> Instrument:
    sym = symbol.strip().upper()
    inst = db.query(Instrument).filter(Instrument.symbol == sym).first()
    if not inst:
        cat = category or categorize_instrument(sym)
        inst = Instrument(symbol=sym, category=cat, is_favorite=False, is_active=True)
        db.add(inst)
        db.commit()
        db.refresh(inst)
    else:
        inst.last_used_at = datetime.now()
        db.commit()
    return inst

def create_instrument(db: Session, data: InstrumentCreate) -> Instrument:
    sym = data.symbol.strip().upper()
    existing = db.query(Instrument).filter(Instrument.symbol == sym).first()
    if existing:
        return existing
    cat = data.category or categorize_instrument(sym)
    inst = Instrument(
        symbol=sym,
        category=cat,
        display_name=data.display_name,
        is_favorite=data.is_favorite,
        is_active=data.is_active,
        description=data.description
    )
    db.add(inst)
    db.commit()
    db.refresh(inst)
    return inst

def update_instrument(db: Session, instrument_id: int, data: InstrumentUpdate) -> Optional[Instrument]:
    inst = db.query(Instrument).filter(Instrument.id == instrument_id).first()
    if not inst:
        return None
    if data.category is not None:
        inst.category = data.category
    if data.display_name is not None:
        inst.display_name = data.display_name
    if data.is_favorite is not None:
        inst.is_favorite = data.is_favorite
    if data.is_active is not None:
        inst.is_active = data.is_active
    if data.description is not None:
        inst.description = data.description
    db.commit()
    db.refresh(inst)
    return inst

def check_instrument_usage(db: Session, instrument_id: int) -> Tuple[Optional[Instrument], int]:
    inst = db.query(Instrument).filter(Instrument.id == instrument_id).first()
    if not inst:
        return None, 0
    clean_sym = inst.symbol.strip().upper()
    usage_count = db.query(func.count(TradingIdea.id)).filter(
        func.upper(func.trim(TradingIdea.instrument)) == clean_sym
    ).scalar() or 0
    return inst, usage_count

def delete_instrument(db: Session, instrument_id: int) -> Tuple[bool, str, int]:
    inst, usage_count = check_instrument_usage(db, instrument_id)
    if not inst:
        return False, "Інструмент не знайдено", 404
    if usage_count > 0:
        return (
            False,
            f"Неможливо видалити інструмент '{inst.symbol}', оскільки він використовується у {usage_count} угодах в журналі. Перемістіть його в архів замість фізичного видалення.",
            409
        )
    db.delete(inst)
    db.commit()
    return True, f"Інструмент '{inst.symbol}' успішно видалено", 200

# --- Strategies Service ---

def list_strategies(db: Session, active_only: Optional[bool] = None) -> List[Strategy]:
    query = db.query(Strategy)
    if active_only is not None:
        query = query.filter(Strategy.is_active == active_only)
    return query.order_by(Strategy.name.asc()).all()

def create_strategy(db: Session, data: StrategyCreate) -> Strategy:
    name = data.name.strip()
    existing = db.query(Strategy).filter(Strategy.name.ilike(name)).first()
    if existing:
        return existing
    strat = Strategy(
        name=name,
        description=data.description or "",
        target_markets=data.target_markets or "",
        target_sessions=data.target_sessions or "",
        timeframes=data.timeframes or "",
        rules_notes=data.rules_notes or "",
        is_active=data.is_active
    )
    db.add(strat)
    db.commit()
    db.refresh(strat)
    return strat

def update_strategy(db: Session, strategy_id: int, data: StrategyUpdate) -> Optional[Strategy]:
    strat = db.query(Strategy).filter(Strategy.id == strategy_id).first()
    if not strat:
        return None
    if data.name is not None:
        strat.name = data.name.strip()
    if data.description is not None:
        strat.description = data.description
    if data.target_markets is not None:
        strat.target_markets = data.target_markets
    if data.target_sessions is not None:
        strat.target_sessions = data.target_sessions
    if data.timeframes is not None:
        strat.timeframes = data.timeframes
    if data.rules_notes is not None:
        strat.rules_notes = data.rules_notes
    if data.is_active is not None:
        strat.is_active = data.is_active
    strat.updated_at = datetime.now()
    db.commit()
    db.refresh(strat)
    return strat

# --- Setup Factors Service ---

def list_setup_factors(db: Session, active_only: Optional[bool] = None) -> List[SetupFactor]:
    query = db.query(SetupFactor)
    if active_only is not None:
        query = query.filter(SetupFactor.is_active == active_only)
    return query.order_by(SetupFactor.category.asc(), SetupFactor.name.asc()).all()

def create_setup_factor(db: Session, data: SetupFactorCreate) -> SetupFactor:
    name = data.name.strip()
    existing = db.query(SetupFactor).filter(SetupFactor.name.ilike(name)).first()
    if existing:
        return existing
    factor = SetupFactor(name=name, category=data.category or "General", is_active=data.is_active)
    db.add(factor)
    db.commit()
    db.refresh(factor)
    return factor

def update_setup_factor(db: Session, factor_id: int, data: SetupFactorUpdate) -> Optional[SetupFactor]:
    factor = db.query(SetupFactor).filter(SetupFactor.id == factor_id).first()
    if not factor:
        return None
    if data.name is not None:
        factor.name = data.name.strip()
    if data.category is not None:
        factor.category = data.category
    if data.is_active is not None:
        factor.is_active = data.is_active
    db.commit()
    db.refresh(factor)
    return factor
