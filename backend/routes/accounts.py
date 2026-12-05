from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import List, Optional

from backend.database import get_db
from backend.schemas.account import AccountCreate, AccountUpdate, AccountResponse
from backend.services.account_service import list_accounts, get_account, create_account, update_account

router = APIRouter(prefix="/accounts", tags=["Accounts"])

@router.get("", response_model=List[AccountResponse])
def get_all_accounts(active_only: Optional[bool] = None, db: Session = Depends(get_db)):
    return list_accounts(db, active_only=active_only)

@router.post("", response_model=AccountResponse, status_code=status.HTTP_201_CREATED)
def create_new_account(data: AccountCreate, db: Session = Depends(get_db)):
    acc = create_account(db, data)
    resp = AccountResponse.model_validate(acc)
    resp.executions_count = 0
    return resp

@router.get("/{account_id}", response_model=AccountResponse)
def get_single_account(account_id: int, db: Session = Depends(get_db)):
    acc = get_account(db, account_id)
    if not acc:
        raise HTTPException(status_code=404, detail="Account not found")
    resp = AccountResponse.model_validate(acc)
    resp.executions_count = len(acc.executions)
    return resp

@router.put("/{account_id}", response_model=AccountResponse)
def update_existing_account(account_id: int, data: AccountUpdate, db: Session = Depends(get_db)):
    acc = update_account(db, account_id, data)
    if not acc:
        raise HTTPException(status_code=404, detail="Account not found")
    resp = AccountResponse.model_validate(acc)
    resp.executions_count = len(acc.executions)
    return resp

@router.delete("/{account_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_existing_account(account_id: int, db: Session = Depends(get_db)):
    acc = get_account(db, account_id)
    if not acc:
        raise HTTPException(status_code=404, detail="Account not found")
    try:
        from backend.services.account_service import delete_account
        delete_account(db, account_id)
    except ValueError as e:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(e))
    return None
