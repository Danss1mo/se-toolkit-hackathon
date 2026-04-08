from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import func, extract
from datetime import date, timedelta
from typing import List
from pydantic import BaseModel

from ..database import get_db
from ..models import Budget, Debt, SavingsGoal, Transaction
from ..routes.auth import require_user, User

router = APIRouter()


class Notification(BaseModel):
    type: str
    title: str
    message: str
    severity: str  # info, warning, error, success
    data: dict = {}


class NotificationSettings(BaseModel):
    daily_reminder: bool = True
    budget_warnings: bool = True
    debt_reminders: bool = True
    goal_milestones: bool = True


@router.get("/notifications/", response_model=List[Notification])
def get_notifications(
    db: Session = Depends(get_db),
    user: User = Depends(require_user)
):
    """Get all pending notifications for the user"""
    notifications = []
    today = date.today()

    # Budget warnings
    budget = db.query(Budget).filter(
        Budget.month == today.month,
        Budget.year == today.year,
        Budget.user_id == user.id
    ).first()

    if budget and budget.amount > 0:
        # Calculate spent this month
        spent = db.query(func.sum(Transaction.amount)).filter(
            Transaction.type == "expense",
            Transaction.user_id == user.id,
            extract('month', Transaction.date) == today.month,
            extract('year', Transaction.date) == today.year
        ).scalar() or 0

        percentage = (spent / budget.amount * 100) if budget.amount > 0 else 0

        if percentage >= 100:
            notifications.append(Notification(
                type="budget_exceeded",
                title="Budget Exceeded!",
                message=f"You've spent {percentage:.0f}% of your monthly budget",
                severity="error",
                data={"percentage": percentage}
            ))
        elif percentage >= 90:
            notifications.append(Notification(
                type="budget_warning",
                title="Budget Warning",
                message=f"You've spent {percentage:.0f}% of your monthly budget",
                severity="warning",
                data={"percentage": percentage}
            ))
        elif percentage >= 80:
            notifications.append(Notification(
                type="budget_caution",
                title="Budget Caution",
                message=f"You've spent {percentage:.0f}% of your monthly budget",
                severity="info",
                data={"percentage": percentage}
            ))

    # Debt due reminders
    debts = db.query(Debt).filter(
        Debt.is_paid == False,
        Debt.user_id == user.id,
        Debt.due_date != None,
        Debt.due_date <= today + timedelta(days=3)
    ).all()

    for debt in debts:
        days_until = (debt.due_date - today).days if debt.due_date else 0
        if debt.is_owed_to_user:
            notifications.append(Notification(
                type="debt_reminder",
                title="Debt Reminder",
                message=f"{debt.person_name} owes you {debt.amount} {debt.currency} (due in {days_until} days)",
                severity="info",
                data={"debt_id": debt.id}
            ))
        else:
            notifications.append(Notification(
                type="debt_reminder",
                title="Payment Due Soon",
                message=f"You owe {debt.person_name} {debt.amount} {debt.currency} (due in {days_until} days)",
                severity="warning",
                data={"debt_id": debt.id}
            ))

    # Goal milestones
    goals = db.query(SavingsGoal).filter(SavingsGoal.user_id == user.id).all()

    for goal in goals:
        if goal.target_amount > 0:
            percentage = (goal.current_amount / goal.target_amount * 100)

            # Check for 50%, 75%, 100% milestones
            if percentage >= 100 and percentage < 101:  # Only notify once at 100%
                notifications.append(Notification(
                    type="goal_complete",
                    title="Goal Complete!",
                    message=f"Congratulations! You've reached your goal: {goal.name}",
                    severity="success",
                    data={"goal_id": goal.id, "percentage": percentage}
                ))
            elif percentage >= 75 and percentage < 76:
                notifications.append(Notification(
                    type="goal_milestone",
                    title="Goal Milestone",
                    message=f"You're 75% towards your goal: {goal.name}",
                    severity="info",
                    data={"goal_id": goal.id, "percentage": percentage}
                ))
            elif percentage >= 50 and percentage < 51:
                notifications.append(Notification(
                    type="goal_milestone",
                    title="Goal Milestone",
                    message=f"You're halfway to your goal: {goal.name}",
                    severity="info",
                    data={"goal_id": goal.id, "percentage": percentage}
                ))

    return notifications


@router.get("/notifications/settings", response_model=NotificationSettings)
def get_notification_settings(user: User = Depends(require_user)):
    """Get user's notification settings"""
    # For now, return default settings
    # In production, store these in database
    return NotificationSettings()


@router.put("/notifications/settings", response_model=NotificationSettings)
def update_notification_settings(
    settings: NotificationSettings,
    user: User = Depends(require_user)
):
    """Update user's notification settings"""
    # For now, just return the settings
    # In production, store these in database
    return settings