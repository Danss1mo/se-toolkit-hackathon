from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import date, timedelta
from typing import List

from ..database import get_db
from ..models import Debt, Transaction
from ..schemas import DebtCreate, DebtUpdate, DebtResponse, DebtSummary
from ..routes.auth import require_user, User

router = APIRouter()


@router.post("/debts/", response_model=DebtResponse)
def create_debt(
    debt: DebtCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Create a new debt record"""
    db_debt = Debt(
        person_name=debt.person_name,
        amount=debt.amount,
        currency=debt.currency,
        description=debt.description,
        due_date=debt.due_date,
        is_owed_to_user=debt.is_owed_to_user,
        is_paid=False,
        user_id=user.id
    )
    db.add(db_debt)
    db.commit()
    db.refresh(db_debt)
    return db_debt


@router.get("/debts/", response_model=DebtSummary)
def list_debts(
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """List all debts with summary"""
    debts = db.query(Debt).filter(
        Debt.is_paid == False,
        Debt.user_id == user.id
    ).all()

    total_owed_to_user = sum(d.amount for d in debts if d.is_owed_to_user)
    total_user_owes = sum(d.amount for d in debts if not d.is_owed_to_user)
    net_balance = total_owed_to_user - total_user_owes

    return DebtSummary(
        total_owed_to_user=total_owed_to_user,
        total_user_owes=total_user_owes,
        net_balance=net_balance,
        debts=[DebtResponse.model_validate(d) for d in debts]
    )


@router.get("/debts/upcoming/", response_model=List[DebtResponse])
def get_upcoming_debts(
    days: int = 3,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Get debts due within next N days"""
    today = date.today()
    end_date = today + timedelta(days=days)

    debts = db.query(Debt).filter(
        Debt.is_paid == False,
        Debt.user_id == user.id,
        Debt.due_date >= today,
        Debt.due_date <= end_date
    ).order_by(Debt.due_date).all()

    return [DebtResponse.model_validate(d) for d in debts]


@router.put("/debts/{debt_id}", response_model=DebtResponse)
def update_debt(
    debt_id: int,
    debt: DebtUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Update debt record"""
    db_debt = db.query(Debt).filter(
        Debt.id == debt_id,
        Debt.user_id == user.id
    ).first()
    if not db_debt:
        raise HTTPException(status_code=404, detail="Debt not found")

    update_data = debt.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(db_debt, key, value)

    db.commit()
    db.refresh(db_debt)
    return db_debt


@router.put("/debts/{debt_id}/mark-paid")
def mark_debt_paid(
    debt_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Mark debt as paid and create transaction"""
    db_debt = db.query(Debt).filter(
        Debt.id == debt_id,
        Debt.user_id == user.id
    ).first()
    if not db_debt:
        raise HTTPException(status_code=404, detail="Debt not found")

    # Create transaction based on debt type
    if db_debt.is_owed_to_user:
        # Someone owed user money and paid - it's income
        transaction = Transaction(
            amount=db_debt.amount,
            description=f"Debt payment from {db_debt.person_name}",
            type="income",
            category="Other",
            currency=db_debt.currency,
            date=date.today(),
            user_id=user.id
        )
    else:
        # User owed someone and paid - it's expense
        transaction = Transaction(
            amount=db_debt.amount,
            description=f"Debt payment to {db_debt.person_name}",
            type="expense",
            category="Other",
            currency=db_debt.currency,
            date=date.today(),
            user_id=user.id
        )

    db.add(transaction)
    db_debt.is_paid = True
    db.commit()

    return {
        "message": "Debt marked as paid and transaction created",
        "transaction_type": transaction.type,
        "amount": transaction.amount,
        "currency": transaction.currency
    }


@router.delete("/debts/{debt_id}")
def delete_debt(
    debt_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Delete debt record"""
    debt = db.query(Debt).filter(
        Debt.id == debt_id,
        Debt.user_id == user.id
    ).first()
    if not debt:
        raise HTTPException(status_code=404, detail="Debt not found")

    db.delete(debt)
    db.commit()
    return {"message": "Debt deleted"}