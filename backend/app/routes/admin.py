from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func
from typing import List
from pydantic import BaseModel

from ..database import get_db
from ..models import User, Transaction, Budget, SavingsGoal, Debt, RecurringTransaction
from ..routes.auth import require_user, User

router = APIRouter()


class AdminUserResponse(BaseModel):
    id: int
    email: str
    name: str | None
    is_admin: bool
    created_at: str
    transaction_count: int
    total_transactions_amount: float

    class Config:
        from_attributes = True


class AdminStats(BaseModel):
    total_users: int
    total_transactions: int
    total_income: float
    total_expenses: float
    active_users_today: int


def require_admin(user: User = Depends(require_user)) -> User:
    if not user.is_admin:
        raise HTTPException(status_code=403, detail="Admin access required")
    return user


@router.get("/admin/users", response_model=List[AdminUserResponse])
def list_users(
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    """List all users with their stats"""
    from sqlalchemy import func

    # Single query with subquery for transaction counts and amounts
    tx_counts = db.query(
        Transaction.user_id,
        func.count(Transaction.id).label('count'),
        func.sum(Transaction.amount).label('total')
    ).group_by(Transaction.user_id).subquery()

    users = db.query(
        User,
        func.coalesce(tx_counts.c.count, 0).label('transaction_count'),
        func.coalesce(tx_counts.c.total, 0).label('total_transactions_amount')
    ).outerjoin(tx_counts, User.id == tx_counts.c.user_id).all()

    return [
        AdminUserResponse(
            id=user.id,
            email=user.email,
            name=user.name,
            is_admin=user.is_admin,
            created_at=str(user.created_at),
            transaction_count=int(tx_count),
            total_transactions_amount=float(total_amount or 0)
        )
        for user, tx_count, total_amount in users
    ]


@router.get("/admin/stats", response_model=AdminStats)
def get_admin_stats(
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    """Get overall system statistics"""
    from datetime import date

    total_users = db.query(User).count()
    total_transactions = db.query(Transaction).count()

    total_income = db.query(Transaction).filter(
        Transaction.type == "income"
    ).with_entities(func.sum(Transaction.amount)).scalar() or 0

    total_expenses = db.query(Transaction).filter(
        Transaction.type == "expense"
    ).with_entities(func.sum(Transaction.amount)).scalar() or 0

    # Users with transactions today
    today = date.today()
    active_today = db.query(Transaction).filter(
        Transaction.date == today
    ).with_entities(func.count(func.distinct(Transaction.user_id))).scalar() or 0

    return AdminStats(
        total_users=total_users,
        total_transactions=total_transactions,
        total_income=float(total_income),
        total_expenses=float(total_expenses),
        active_users_today=active_today
    )


@router.delete("/admin/users/{user_id}")
def delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    """Delete a user and all their data"""
    if user_id == admin.id:
        raise HTTPException(status_code=400, detail="Cannot delete yourself")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    # Delete all user's data
    db.query(Transaction).filter(Transaction.user_id == user_id).delete()
    db.query(Budget).filter(Budget.user_id == user_id).delete()
    db.query(SavingsGoal).filter(SavingsGoal.user_id == user_id).delete()
    db.query(Debt).filter(Debt.user_id == user_id).delete()
    db.query(RecurringTransaction).filter(RecurringTransaction.user_id == user_id).delete()

    # Delete user
    db.delete(user)
    db.commit()

    return {"message": "User deleted successfully", "user_id": user_id}


@router.post("/admin/users/{user_id}/make-admin")
def make_admin(
    user_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    """Make a user an admin"""
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user.is_admin = True
    db.commit()

    return {"message": "User promoted to admin", "user_id": user_id}


@router.post("/admin/users/{user_id}/remove-admin")
def remove_admin(
    user_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    """Remove admin privileges from a user"""
    if user_id == admin.id:
        raise HTTPException(status_code=400, detail="Cannot remove your own admin privileges")

    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    user.is_admin = False
    db.commit()

    return {"message": "Admin privileges removed", "user_id": user_id}


@router.get("/admin/users/{user_id}/transactions")
def get_user_transactions(
    user_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    """Get all transactions for a specific user"""
    transactions = db.query(Transaction).filter(
        Transaction.user_id == user_id
    ).order_by(Transaction.date.desc()).limit(100).all()

    return [{"id": t.id, "date": str(t.date), "description": t.description,
             "amount": t.amount, "type": t.type, "category": t.category}
            for t in transactions]