from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import date, timedelta
from typing import List
from pydantic import BaseModel
from datetime import datetime as dt

from ..database import get_db
from ..models import RecurringTransaction, Transaction
from ..schemas import RecurringCreate, RecurringUpdate, RecurringResponse
from ..routes.auth import require_user, User

router = APIRouter()

# Days to add for each recurrence type
RECURRENCE_DAYS = {
    "daily": 1,
    "weekly": 7,
    "monthly": 30,
    "yearly": 365
}


def calculate_next_date(current_date: date, recurrence_type: str) -> date:
    """Calculate next occurrence date"""
    days = RECURRENCE_DAYS.get(recurrence_type, 30)
    return current_date + timedelta(days=days)


def process_recurring_transactions(db: Session, user_id: int):
    """Check all active recurring transactions and create new ones if due"""
    today = date.today()
    recurring_list = db.query(RecurringTransaction).filter(
        RecurringTransaction.is_active == True,
        RecurringTransaction.next_date <= today,
        RecurringTransaction.user_id == user_id
    ).all()

    created_count = 0
    for recurring in recurring_list:
        # Create new transaction
        new_transaction = Transaction(
            amount=recurring.amount,
            description=recurring.description,
            type=recurring.type,
            category=recurring.category,
            currency=recurring.currency,
            date=today,
            recurring_id=recurring.id,
            user_id=recurring.user_id
        )
        db.add(new_transaction)

        # Update recurring record
        recurring.last_created = today
        recurring.next_date = calculate_next_date(today, recurring.recurrence_type)
        created_count += 1

    if created_count > 0:
        db.commit()

    return created_count


@router.post("/recurring/", response_model=RecurringResponse)
def create_recurring(
    recurring: RecurringCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Create a new recurring transaction"""
    # Process any due recurring transactions first
    process_recurring_transactions(db, user.id)

    db_recurring = RecurringTransaction(
        amount=recurring.amount,
        description=recurring.description,
        type=recurring.type,
        category=recurring.category,
        currency=recurring.currency,
        recurrence_type=recurring.recurrence_type,
        next_date=recurring.next_date,
        is_active=True,
        user_id=user.id
    )
    db.add(db_recurring)
    db.commit()
    db.refresh(db_recurring)
    return db_recurring


@router.get("/recurring/", response_model=List[RecurringResponse])
def list_recurring(
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """List all recurring transactions"""
    # Check and create any due recurring transactions
    process_recurring_transactions(db, user.id)

    return db.query(RecurringTransaction).filter(
        RecurringTransaction.user_id == user.id
    ).order_by(RecurringTransaction.next_date).all()


@router.get("/recurring/{recurring_id}", response_model=RecurringResponse)
def get_recurring(
    recurring_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Get specific recurring transaction"""
    recurring = db.query(RecurringTransaction).filter(
        RecurringTransaction.id == recurring_id,
        RecurringTransaction.user_id == user.id
    ).first()
    if not recurring:
        raise HTTPException(status_code=404, detail="Recurring transaction not found")
    return recurring


@router.put("/recurring/{recurring_id}", response_model=RecurringResponse)
def update_recurring(
    recurring_id: int,
    recurring: RecurringUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Update recurring transaction"""
    db_recurring = db.query(RecurringTransaction).filter(
        RecurringTransaction.id == recurring_id,
        RecurringTransaction.user_id == user.id
    ).first()
    if not db_recurring:
        raise HTTPException(status_code=404, detail="Recurring transaction not found")

    update_data = recurring.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(db_recurring, key, value)

    db.commit()
    db.refresh(db_recurring)
    return db_recurring


@router.delete("/recurring/{recurring_id}")
def delete_recurring(
    recurring_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Delete recurring transaction"""
    recurring = db.query(RecurringTransaction).filter(
        RecurringTransaction.id == recurring_id,
        RecurringTransaction.user_id == user.id
    ).first()
    if not recurring:
        raise HTTPException(status_code=404, detail="Recurring transaction not found")

    db.delete(recurring)
    db.commit()
    return {"message": "Recurring transaction deleted"}


@router.post("/recurring/process")
def manually_process_recurring(
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Manually process all due recurring transactions"""
    count = process_recurring_transactions(db, user.id)
    return {"message": f"Processed {count} recurring transactions"}


@router.post("/recurring/{recurring_id}/skip")
def skip_next_occurrence(
    recurring_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Skip the next occurrence of a recurring transaction"""
    recurring = db.query(RecurringTransaction).filter(
        RecurringTransaction.id == recurring_id,
        RecurringTransaction.user_id == user.id
    ).first()
    if not recurring:
        raise HTTPException(status_code=404, detail="Recurring transaction not found")

    # Move to next occurrence
    recurring.next_date = calculate_next_date(recurring.next_date, recurring.recurrence_type)
    db.commit()

    return {"message": "Skipped next occurrence", "next_date": recurring.next_date}