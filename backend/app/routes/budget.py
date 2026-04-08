from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func, extract
from datetime import date
from typing import Optional

from ..database import get_db
from ..models import Budget, Transaction
from ..schemas import BudgetCreate, BudgetResponse, BudgetProgress
from ..routes.auth import require_user, User
import httpx

router = APIRouter()

# Exchange rates cache
_rates_cache = None
_rates_time = None

async def get_exchange_rates():
    """Get exchange rates from API"""
    global _rates_cache, _rates_time
    from datetime import datetime

    # Cache for 5 minutes
    if _rates_cache and _rates_time:
        elapsed = (datetime.now() - _rates_time).total_seconds()
        if elapsed < 300:
            return _rates_cache

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.get("https://open.er-api.com/v6/latest/USD")
            if response.status_code == 200:
                data = response.json()
                _rates_cache = data.get("rates", {})
                _rates_time = datetime.now()
                return _rates_cache
    except:
        pass

    # Fallback rates
    return {
        "USD": 1.0, "EUR": 0.87, "RUB": 80.2, "GBP": 0.76, "JPY": 151.5, "KZT": 472.6
    }


def convert_to_currency(amount: float, from_currency: str, to_currency: str, rates: dict) -> float:
    """Convert amount from one currency to another using rates"""
    if from_currency == to_currency:
        return amount

    # Get rate to USD
    from_rate = rates.get(from_currency, 1)
    to_rate = rates.get(to_currency, 1)

    # Convert: amount -> USD -> target
    amount_in_usd = amount / from_rate
    return amount_in_usd * to_rate


@router.post("/budget/", response_model=BudgetResponse)
def set_budget(
    budget: BudgetCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Set monthly budget limit"""
    existing = db.query(Budget).filter(
        Budget.month == budget.month,
        Budget.year == budget.year,
        Budget.user_id == user.id
    ).first()

    if existing:
        existing.amount = budget.amount
        existing.currency = budget.currency
        db.commit()
        db.refresh(existing)
        return existing

    db_budget = Budget(
        amount=budget.amount,
        currency=budget.currency,
        month=budget.month,
        year=budget.year,
        user_id=user.id
    )
    db.add(db_budget)
    db.commit()
    db.refresh(db_budget)
    return db_budget


@router.get("/budget/", response_model=BudgetProgress)
async def get_budget(
    month: Optional[int] = None,
    year: Optional[int] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Get current budget and spending progress"""
    import asyncio

    today = date.today()
    target_month = month or today.month
    target_year = year or today.year

    budget = db.query(Budget).filter(
        Budget.month == target_month,
        Budget.year == target_year,
        Budget.user_id == user.id
    ).first()

    budget_amount = budget.amount if budget else 0
    budget_currency = budget.currency if budget else "USD"

    # Get all expense transactions for the month
    transactions = db.query(Transaction).filter(
        Transaction.type == "expense",
        Transaction.user_id == user.id,
        extract('month', Transaction.date) == target_month,
        extract('year', Transaction.date) == target_year
    ).all()

    # Get exchange rates
    rates = await get_exchange_rates()

    # Convert all expenses to budget currency and sum
    total_spent = 0
    for t in transactions:
        tx_currency = t.currency or "USD"
        converted_amount = convert_to_currency(t.amount, tx_currency, budget_currency, rates)
        total_spent += converted_amount

    remaining = budget_amount - total_spent
    percentage = (total_spent / budget_amount * 100) if budget_amount > 0 else 0

    return BudgetProgress(
        budget=budget_amount,
        currency=budget_currency,
        spent=round(total_spent, 2),
        remaining=round(remaining, 2),
        percentage=min(percentage, 100),
        month=target_month,
        year=target_year
    )


@router.delete("/budget/")
def reset_budget(
    month: int,
    year: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Reset budget for a specific month"""
    budget = db.query(Budget).filter(
        Budget.month == month,
        Budget.year == year,
        Budget.user_id == user.id
    ).first()

    if not budget:
        raise HTTPException(status_code=404, detail="Budget not found")

    db.delete(budget)
    db.commit()
    return {"message": "Budget reset successfully"}