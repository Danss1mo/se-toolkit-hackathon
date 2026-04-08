from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func
from typing import List
from datetime import date
import csv
import io

from ..database import get_db
from ..models import Transaction
from ..schemas import TransactionCreate, TransactionUpdate, TransactionResponse, CategoryTotal
from ..routes.auth import require_user, User

router = APIRouter()


@router.get("/transactions/", response_model=List[TransactionResponse])
def get_transactions(
    category: str = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    query = db.query(Transaction).filter(Transaction.user_id == user.id).order_by(Transaction.date.desc())
    if category and category != "All":
        query = query.filter(Transaction.category == category)
    return query.all()


@router.post("/transactions/", response_model=TransactionResponse)
def create_transaction(
    transaction: TransactionCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    db_transaction = Transaction(
        amount=transaction.amount,
        description=transaction.description,
        type=transaction.type,
        category=transaction.category,
        currency=transaction.currency,
        date=transaction.date,
        user_id=user.id
    )
    db.add(db_transaction)
    db.commit()
    db.refresh(db_transaction)
    return db_transaction


@router.put("/transactions/{transaction_id}", response_model=TransactionResponse)
def update_transaction(
    transaction_id: int,
    transaction: TransactionUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    from datetime import datetime

    db_transaction = db.query(Transaction).filter(
        Transaction.id == transaction_id,
        Transaction.user_id == user.id
    ).first()
    if not db_transaction:
        raise HTTPException(status_code=404, detail="Transaction not found")

    update_data = transaction.model_dump(exclude_unset=True)

    # Convert date string to date object if needed
    if 'date' in update_data and isinstance(update_data['date'], str):
        update_data['date'] = datetime.strptime(update_data['date'], '%Y-%m-%d').date()

    for key, value in update_data.items():
        setattr(db_transaction, key, value)

    db.commit()
    db.refresh(db_transaction)
    return db_transaction


@router.delete("/transactions/{transaction_id}")
def delete_transaction(
    transaction_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    db_transaction = db.query(Transaction).filter(
        Transaction.id == transaction_id,
        Transaction.user_id == user.id
    ).first()
    if not db_transaction:
        raise HTTPException(status_code=404, detail="Transaction not found")

    db.delete(db_transaction)
    db.commit()
    return {"message": "Transaction deleted successfully"}


@router.get("/transactions/categories/", response_model=List[CategoryTotal])
def get_category_totals(
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    results = (
        db.query(
            Transaction.category,
            func.sum(Transaction.amount).label("total")
        )
        .filter(Transaction.type == "expense", Transaction.user_id == user.id)
        .group_by(Transaction.category)
        .all()
    )
    return [CategoryTotal(category=r[0], total=r[1]) for r in results]


@router.get("/transactions/balance/")
async def get_balance(
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    from .rates import fetch_rates_from_api

    # Get user's default currency
    user_currency = user.default_currency or "USD"

    # Get all transactions
    transactions = db.query(Transaction).filter(Transaction.user_id == user.id).all()

    # Try to get exchange rates
    rates = None
    try:
        rates_data = await fetch_rates_from_api(user_currency)
        rates = rates_data.get("rates", {})
    except:
        rates = None

    def convert_amount(amount: float, from_currency: str) -> float:
        if not rates or from_currency == user_currency:
            return amount
        from_rate = rates.get(from_currency, 1)
        to_rate = rates.get(user_currency, 1)
        if from_currency == "USD":
            return amount * to_rate
        if user_currency == "USD":
            return amount / from_rate
        return amount * to_rate / from_rate

    total_income = 0.0
    total_expenses = 0.0

    for t in transactions:
        converted = convert_amount(t.amount, t.currency or "USD")
        if t.type == "income":
            total_income += converted
        elif t.type == "expense":
            total_expenses += converted

    return {
        "balance": total_income - total_expenses,
        "income": total_income,
        "expenses": total_expenses,
        "currency": user_currency
    }


@router.get("/transactions/stats/")
async def get_stats(
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    from .rates import fetch_rates_from_api

    user_currency = user.default_currency or "USD"

    transactions = db.query(Transaction).filter(
        Transaction.type == "expense",
        Transaction.user_id == user.id
    ).all()

    rates = None
    try:
        rates_data = await fetch_rates_from_api(user_currency)
        rates = rates_data.get("rates", {})
    except:
        rates = None

    def convert_amount(amount: float, from_currency: str) -> float:
        if not rates or from_currency == user_currency:
            return amount
        from_rate = rates.get(from_currency, 1)
        to_rate = rates.get(user_currency, 1)
        if from_currency == "USD":
            return amount * to_rate
        if user_currency == "USD":
            return amount / from_rate
        return amount * to_rate / from_rate

    by_category = {}
    for t in transactions:
        converted = convert_amount(t.amount, t.currency or "USD")
        by_category[t.category] = by_category.get(t.category, 0) + converted

    return {"by_category": by_category, "currency": user_currency}


@router.get("/transactions/export/")
def export_transactions(
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    transactions = db.query(Transaction).filter(
        Transaction.user_id == user.id
    ).order_by(Transaction.date.desc()).all()

    output = io.StringIO()
    writer = csv.writer(output)

    writer.writerow(["ID", "Date", "Type", "Category", "Currency", "Description", "Amount"])

    for t in transactions:
        writer.writerow([t.id, t.date, t.type, t.category, t.currency or 'USD', t.description, t.amount])

    output.seek(0)
    return {"csv": output.getvalue()}