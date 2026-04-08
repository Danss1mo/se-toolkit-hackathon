from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func, extract
from datetime import date, timedelta
from typing import List

from ..database import get_db
from ..models import Transaction
from ..schemas import DailyExpense, CategorySpending, IncomeVsExpense
from ..routes.auth import require_user, User
from ..routes.rates import fetch_rates_from_api

router = APIRouter()


def get_rates_for_currency(user_currency: str):
    """Synchronously get rates - for use in sync functions"""
    import asyncio
    try:
        loop = asyncio.get_event_loop()
    except RuntimeError:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)

    try:
        rates_data = loop.run_until_complete(fetch_rates_from_api(user_currency))
        return rates_data.get("rates", {})
    except:
        return None


def convert_amount(amount: float, from_currency: str, to_currency: str, rates: dict) -> float:
    if not rates or from_currency == to_currency:
        return amount
    from_rate = rates.get(from_currency, 1)
    to_rate = rates.get(to_currency, 1)
    if from_currency == "USD":
        return amount * to_rate
    if to_currency == "USD":
        return amount / from_rate
    return amount * to_rate / from_rate


@router.get("/analytics/daily/", response_model=List[DailyExpense])
def get_daily_expenses(
    days: int = 30,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Get daily expenses for the last N days"""
    end_date = date.today()
    start_date = end_date - timedelta(days=days)

    results = db.query(
        Transaction.date,
        func.sum(Transaction.amount).label('amount')
    ).filter(
        Transaction.type == "expense",
        Transaction.user_id == user.id,
        Transaction.date >= start_date,
        Transaction.date <= end_date
    ).group_by(Transaction.date).order_by(Transaction.date).all()

    return [DailyExpense(date=r[0], amount=float(r[1])) for r in results]


@router.get("/analytics/category-top/", response_model=List[CategorySpending])
def get_top_categories(
    limit: int = 5,
    days: int = 30,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Get top spending categories"""
    end_date = date.today()
    start_date = end_date - timedelta(days=days)

    results = db.query(
        Transaction.category,
        func.sum(Transaction.amount).label('total')
    ).filter(
        Transaction.type == "expense",
        Transaction.user_id == user.id,
        Transaction.date >= start_date,
        Transaction.date <= end_date
    ).group_by(Transaction.category).order_by(
        func.sum(Transaction.amount).desc()
    ).limit(limit).all()

    total_spent = sum(r[1] for r in results) or 1

    return [
        CategorySpending(
            category=r[0],
            amount=float(r[1]),
            percentage=round((r[1] / total_spent) * 100, 1)
        ) for r in results
    ]


@router.get("/analytics/income-vs-expense/", response_model=List[IncomeVsExpense])
def get_income_vs_expense(
    months: int = 6,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Get income vs expenses comparison for last N months"""
    end_date = date.today()
    results = []

    for i in range(months):
        target_date = end_date - timedelta(days=i * 30)
        target_month = target_date.month
        target_year = target_date.year

        income = db.query(func.sum(Transaction.amount)).filter(
            Transaction.type == "income",
            Transaction.user_id == user.id,
            extract('month', Transaction.date) == target_month,
            extract('year', Transaction.date) == target_year
        ).scalar() or 0

        expense = db.query(func.sum(Transaction.amount)).filter(
            Transaction.type == "expense",
            Transaction.user_id == user.id,
            extract('month', Transaction.date) == target_month,
            extract('year', Transaction.date) == target_year
        ).scalar() or 0

        results.append(IncomeVsExpense(
            period=f"{target_year}-{target_month:02d}",
            income=float(income),
            expense=float(expense)
        ))

    return list(reversed(results))


@router.get("/analytics/summary/")
def get_summary(
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Get overall financial summary"""
    user_currency = user.default_currency or "USD"
    rates = get_rates_for_currency(user_currency)

    today = date.today()
    start_of_month = date(today.year, today.month, 1)

    # Get all transactions and process with currency conversion
    month_transactions = db.query(Transaction).filter(
        Transaction.user_id == user.id,
        Transaction.date >= start_of_month
    ).all()

    all_transactions = db.query(Transaction).filter(
        Transaction.user_id == user.id
    ).all()

    income_month = 0.0
    expense_month = 0.0
    for t in month_transactions:
        converted = convert_amount(t.amount, t.currency or "USD", user_currency, rates)
        if t.type == "income":
            income_month += converted
        elif t.type == "expense":
            expense_month += converted

    income_total = 0.0
    expense_total = 0.0
    for t in all_transactions:
        converted = convert_amount(t.amount, t.currency or "USD", user_currency, rates)
        if t.type == "income":
            income_total += converted
        elif t.type == "expense":
            expense_total += converted

    return {
        "this_month": {
            "income": income_month,
            "expense": expense_month,
            "balance": income_month - expense_month
        },
        "all_time": {
            "income": income_total,
            "expense": expense_total,
            "balance": income_total - expense_total
        },
        "transaction_count": len(all_transactions),
        "currency": user_currency
    }