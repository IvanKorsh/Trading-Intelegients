from typing import List, Optional
from sqlalchemy.orm import Session
from sqlalchemy import func

from backend.models.account import Account
from backend.models.trade import Execution
from backend.schemas.account import AccountCreate, AccountUpdate, AccountResponse

def list_accounts(db: Session, active_only: Optional[bool] = None) -> List[AccountResponse]:
    query = db.query(
        Account,
        func.count(Execution.id).label("executions_count")
    ).outerjoin(Execution, Account.id == Execution.account_id).group_by(Account.id)

    if active_only is not None:
        query = query.filter(Account.is_active == active_only)

    results = query.all()
    out = []
    for acc, count in results:
        resp = AccountResponse.model_validate(acc)
        resp.executions_count = count
        out.append(resp)
    return out

def get_account(db: Session, account_id: int) -> Optional[Account]:
    return db.query(Account).filter(Account.id == account_id).first()

def create_account(db: Session, data: AccountCreate) -> Account:
    account = Account(
        name=data.name,
        provider=data.provider,
        account_type=data.account_type,
        initial_balance=data.initial_balance,
        currency=data.currency,
        default_risk_pct=data.default_risk_pct,
        is_active=data.is_active
    )
    db.add(account)
    db.commit()
    db.refresh(account)
    return account

def update_account(db: Session, account_id: int, data: AccountUpdate) -> Optional[Account]:
    account = get_account(db, account_id)
    if not account:
        return None

    update_dict = data.model_dump(exclude_unset=True)
    for field, val in update_dict.items():
        setattr(account, field, val)

    db.commit()
    db.refresh(account)
    return account

def delete_account(db: Session, account_id: int) -> bool:
    account = get_account(db, account_id)
    if not account:
        return False
    # Strict safety: never delete an account with trading executions!
    execution_count = db.query(Execution).filter(Execution.account_id == account_id).count()
    if execution_count > 0:
        raise ValueError(f"Cannot delete account #{account_id}: it has {execution_count} associated executions. Archive it instead.")

    db.delete(account)
    db.commit()
    return True
