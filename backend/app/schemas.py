from pydantic import BaseModel
from datetime import date, datetime
from typing import Optional, Union, List
from enum import Enum


class TransactionType(str, Enum):
    income = "income"
    expense = "expense"


class Category(str, Enum):
    food = "Food"
    transport = "Transport"
    entertainment = "Entertainment"
    housing = "Housing"
    health = "Health"
    education = "Education"
    shopping = "Shopping"
    bills = "Bills"
    other = "Other"


# User schemas
class UserBase(BaseModel):
    email: str
    name: Optional[str] = None


class UserCreate(UserBase):
    password: str


class UserLogin(BaseModel):
    email: str
    password: str


class UserResponse(UserBase):
    id: int
    created_at: datetime

    class Config:
        from_attributes = True


# Transaction schemas
class TransactionBase(BaseModel):
    amount: float
    description: str
    type: str
    category: str = "Other"
    currency: str = "USD"
    date: date


class TransactionCreate(TransactionBase):
    recurring_id: Optional[int] = None


class TransactionUpdate(BaseModel):
    amount: Optional[float] = None
    description: Optional[str] = None
    type: Optional[str] = None
    category: Optional[str] = None
    currency: Optional[str] = None
    date: Optional[Union[date, str]] = None


class TransactionResponse(TransactionBase):
    id: int
    user_id: Optional[int] = None
    recurring_id: Optional[int] = None

    class Config:
        from_attributes = True


# Budget schemas
class BudgetBase(BaseModel):
    amount: float
    currency: str = "USD"
    month: int
    year: int


class BudgetCreate(BudgetBase):
    pass


class BudgetResponse(BudgetBase):
    id: int
    user_id: Optional[int] = None

    class Config:
        from_attributes = True


class BudgetProgress(BaseModel):
    budget: float
    currency: str
    spent: float
    remaining: float
    percentage: float
    month: int
    year: int


# Recurring transaction schemas
class RecurringBase(BaseModel):
    amount: float
    description: str
    type: str
    category: str = "Other"
    currency: str = "USD"
    recurrence_type: str
    next_date: date


class RecurringCreate(RecurringBase):
    pass


class RecurringUpdate(BaseModel):
    amount: Optional[float] = None
    description: Optional[str] = None
    type: Optional[str] = None
    category: Optional[str] = None
    currency: Optional[str] = None
    recurrence_type: Optional[str] = None
    next_date: Optional[date] = None
    is_active: Optional[bool] = None


class RecurringResponse(RecurringBase):
    id: int
    last_created: Optional[date] = None
    is_active: bool
    user_id: Optional[int] = None

    class Config:
        from_attributes = True


# Savings goal schemas
class GoalBase(BaseModel):
    name: str
    target_amount: float
    current_amount: float = 0
    currency: str = "USD"
    deadline: Optional[date] = None
    category: Optional[str] = None


class GoalCreate(GoalBase):
    pass


class GoalUpdate(BaseModel):
    name: Optional[str] = None
    target_amount: Optional[float] = None
    current_amount: Optional[float] = None
    currency: Optional[str] = None
    deadline: Optional[date] = None
    category: Optional[str] = None


class GoalResponse(GoalBase):
    id: int
    user_id: Optional[int] = None

    class Config:
        from_attributes = True


class GoalProgress(BaseModel):
    goal: GoalResponse
    percentage: float
    daily_savings_needed: Optional[float] = None
    weekly_savings_needed: Optional[float] = None


# Debt schemas
class DebtBase(BaseModel):
    person_name: str
    amount: float
    currency: str = "USD"
    description: Optional[str] = None
    due_date: Optional[date] = None
    is_owed_to_user: bool = True


class DebtCreate(DebtBase):
    pass


class DebtUpdate(BaseModel):
    person_name: Optional[str] = None
    amount: Optional[float] = None
    currency: Optional[str] = None
    description: Optional[str] = None
    due_date: Optional[date] = None
    is_paid: Optional[bool] = None
    is_owed_to_user: Optional[bool] = None


class DebtResponse(DebtBase):
    id: int
    is_paid: bool
    user_id: Optional[int] = None

    class Config:
        from_attributes = True


class DebtSummary(BaseModel):
    total_owed_to_user: float
    total_user_owes: float
    net_balance: float
    debts: List[DebtResponse]


# Analytics schemas
class DailyExpense(BaseModel):
    date: date
    amount: float


class CategorySpending(BaseModel):
    category: str
    amount: float
    percentage: float


class IncomeVsExpense(BaseModel):
    period: str
    income: float
    expense: float


class CategoryTotal(BaseModel):
    category: str
    total: float


# Import/Export schemas
class ImportResult(BaseModel):
    added: int
    skipped: int
    errors: List[str]


class CSVPreview(BaseModel):
    transactions: List[TransactionCreate]
    duplicates: int