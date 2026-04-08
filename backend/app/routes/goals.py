from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from datetime import date
from typing import List
from pydantic import BaseModel

from ..database import get_db
from ..models import SavingsGoal, Transaction
from ..schemas import GoalCreate, GoalUpdate, GoalResponse, GoalProgress
from ..routes.auth import require_user, User
from ..routes.rates import fetch_rates_from_api

router = APIRouter()


class AddSavingsRequest(BaseModel):
    amount: float
    currency: str = None


@router.post("/goals/", response_model=GoalResponse)
def create_goal(
    goal: GoalCreate,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Create a new savings goal"""
    db_goal = SavingsGoal(
        name=goal.name,
        target_amount=goal.target_amount,
        current_amount=goal.current_amount,
        currency=goal.currency,
        deadline=goal.deadline,
        category=goal.category,
        user_id=user.id
    )
    db.add(db_goal)
    db.commit()
    db.refresh(db_goal)
    return db_goal


@router.get("/goals/", response_model=List[GoalProgress])
def list_goals(
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """List all savings goals with progress"""
    goals = db.query(SavingsGoal).filter(SavingsGoal.user_id == user.id).all()

    result = []
    for goal in goals:
        percentage = (goal.current_amount / goal.target_amount * 100) if goal.target_amount > 0 else 0

        daily_savings = None
        weekly_savings = None

        if goal.deadline and goal.deadline > date.today():
            days_remaining = (goal.deadline - date.today()).days
            remaining_amount = goal.target_amount - goal.current_amount

            if days_remaining > 0:
                daily_savings = remaining_amount / days_remaining
                weekly_savings = remaining_amount / (days_remaining / 7)

        result.append(GoalProgress(
            goal=GoalResponse.model_validate(goal),
            percentage=min(percentage, 100),
            daily_savings_needed=daily_savings,
            weekly_savings_needed=weekly_savings
        ))

    return result


@router.put("/goals/{goal_id}", response_model=GoalResponse)
def update_goal(
    goal_id: int,
    goal: GoalUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Update savings goal"""
    db_goal = db.query(SavingsGoal).filter(
        SavingsGoal.id == goal_id,
        SavingsGoal.user_id == user.id
    ).first()
    if not db_goal:
        raise HTTPException(status_code=404, detail="Goal not found")

    update_data = goal.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(db_goal, key, value)

    db.commit()
    db.refresh(db_goal)
    return db_goal


@router.post("/goals/{goal_id}/add-savings/")
async def add_savings(
    goal_id: int,
    data: AddSavingsRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Add savings to a goal and create expense transaction"""
    db_goal = db.query(SavingsGoal).filter(
        SavingsGoal.id == goal_id,
        SavingsGoal.user_id == user.id
    ).first()
    if not db_goal:
        raise HTTPException(status_code=404, detail="Goal not found")

    input_currency = data.currency or db_goal.currency or "USD"
    goal_currency = db_goal.currency or "USD"

    # Convert amount to goal currency if needed (using USD as base)
    amount_to_add = data.amount
    if input_currency != goal_currency:
        try:
            rates_data = await fetch_rates_from_api("USD")
            rates = rates_data.get("rates", {})
            # rates are relative to USD: 1 USD = rates["RUB"] RUB
            rate_from = rates.get(input_currency, 1)
            rate_to = rates.get(goal_currency, 1)
            # Convert: input_currency -> USD -> goal_currency
            amount_in_usd = data.amount / rate_from
            amount_to_add = amount_in_usd * rate_to
        except:
            pass  # If conversion fails, use original amount

    db_goal.current_amount += amount_to_add

    # Create expense transaction in input currency
    transaction = Transaction(
        amount=data.amount,
        description=f"Savings for: {db_goal.name}",
        type="expense",
        category="Savings",
        currency=input_currency,
        date=date.today(),
        user_id=user.id
    )
    db.add(transaction)

    db.commit()
    db.refresh(db_goal)

    return {
        "message": "Savings added",
        "current_amount": db_goal.current_amount,
        "currency": db_goal.currency,
        "transaction_created": True
    }


@router.delete("/goals/{goal_id}")
def delete_goal(
    goal_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Delete savings goal"""
    goal = db.query(SavingsGoal).filter(
        SavingsGoal.id == goal_id,
        SavingsGoal.user_id == user.id
    ).first()
    if not goal:
        raise HTTPException(status_code=404, detail="Goal not found")

    db.delete(goal)
    db.commit()
    return {"message": "Goal deleted"}