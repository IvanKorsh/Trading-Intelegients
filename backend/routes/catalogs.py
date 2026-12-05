from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List, Optional

from backend.database import get_db
from backend.schemas.catalogs import (
    InstrumentCreate, InstrumentUpdate, InstrumentResponse, InstrumentUsageResponse,
    StrategyCreate, StrategyUpdate, StrategyResponse,
    SetupFactorCreate, SetupFactorUpdate, SetupFactorResponse
)
from backend.services.catalog_service import (
    list_instruments, create_instrument, update_instrument, check_instrument_usage, delete_instrument,
    list_strategies, create_strategy, update_strategy,
    list_setup_factors, create_setup_factor, update_setup_factor
)

router = APIRouter(prefix="/catalogs", tags=["Catalogs"])

# --- Instruments ---
@router.get("/instruments", response_model=List[InstrumentResponse])
def get_all_instruments(
    favorites_only: bool = False,
    active_only: Optional[bool] = None,
    db: Session = Depends(get_db)
):
    return list_instruments(db, favorite_only=favorites_only, active_only=active_only)

@router.post("/instruments", response_model=InstrumentResponse, status_code=status.HTTP_201_CREATED)
def add_instrument(data: InstrumentCreate, db: Session = Depends(get_db)):
    return create_instrument(db, data)

@router.get("/instruments/{instrument_id}/usage", response_model=InstrumentUsageResponse)
def get_instrument_usage(instrument_id: int, db: Session = Depends(get_db)):
    inst, usage_count = check_instrument_usage(db, instrument_id)
    if not inst:
        raise HTTPException(status_code=404, detail="Instrument not found")
    return InstrumentUsageResponse(
        instrument_id=inst.id,
        symbol=inst.symbol,
        usage_count=usage_count,
        can_delete=(usage_count == 0)
    )

@router.put("/instruments/{instrument_id}", response_model=InstrumentResponse)
def modify_instrument(instrument_id: int, data: InstrumentUpdate, db: Session = Depends(get_db)):
    inst = update_instrument(db, instrument_id, data)
    if not inst:
        raise HTTPException(status_code=404, detail="Instrument not found")
    return inst

@router.delete("/instruments/{instrument_id}", status_code=status.HTTP_200_OK)
def remove_instrument(instrument_id: int, db: Session = Depends(get_db)):
    success, msg, code = delete_instrument(db, instrument_id)
    if not success:
        raise HTTPException(status_code=code, detail=msg)
    return {"status": "success", "message": msg}

# --- Strategies ---
@router.get("/strategies", response_model=List[StrategyResponse])
def get_all_strategies(active_only: Optional[bool] = None, db: Session = Depends(get_db)):
    return list_strategies(db, active_only=active_only)

@router.post("/strategies", response_model=StrategyResponse, status_code=status.HTTP_201_CREATED)
def add_strategy(data: StrategyCreate, db: Session = Depends(get_db)):
    return create_strategy(db, data)

@router.put("/strategies/{strategy_id}", response_model=StrategyResponse)
def modify_strategy(strategy_id: int, data: StrategyUpdate, db: Session = Depends(get_db)):
    strat = update_strategy(db, strategy_id, data)
    if not strat:
        raise HTTPException(status_code=404, detail="Strategy not found")
    return strat

# --- Setup Factors ---
@router.get("/factors", response_model=List[SetupFactorResponse])
def get_all_factors(active_only: Optional[bool] = None, db: Session = Depends(get_db)):
    return list_setup_factors(db, active_only=active_only)

@router.post("/factors", response_model=SetupFactorResponse, status_code=status.HTTP_201_CREATED)
def add_factor(data: SetupFactorCreate, db: Session = Depends(get_db)):
    return create_setup_factor(db, data)

@router.put("/factors/{factor_id}", response_model=SetupFactorResponse)
def modify_factor(factor_id: int, data: SetupFactorUpdate, db: Session = Depends(get_db)):
    fac = update_setup_factor(db, factor_id, data)
    if not fac:
        raise HTTPException(status_code=404, detail="Setup factor not found")
    return fac
