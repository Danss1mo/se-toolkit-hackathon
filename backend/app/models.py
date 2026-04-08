from sqlalchemy import Column, Integer, String, Float, Date, Boolean, ForeignKey, DateTime, Enum
from sqlalchemy.orm import relationship
from .database import Base
from datetime import datetime
import enum


class TransactionType(str, enum.Enum):
    income = "income"
    expense = "expense"


class RecurrenceType(str, enum.Enum):
    daily = "daily"
    weekly = "weekly"
    monthly = "monthly"
    yearly = "yearly"


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=False)
    name = Column(String, nullable=True)
    default_currency = Column(String, default="USD")
    is_admin = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    transactions = relationship("Transaction", back_populates="user")
    budgets = relationship("Budget", back_populates="user")
    goals = relationship("SavingsGoal", back_populates="user")
    debts = relationship("Debt", back_populates="user")
    recurring = relationship("RecurringTransaction", back_populates="user")


class Transaction(Base):
    __tablename__ = "transactions"

    id = Column(Integer, primary_key=True, index=True)
    amount = Column(Float, nullable=False)
    description = Column(String, nullable=False)
    type = Column(String, nullable=False)
    category = Column(String, nullable=False, default="Other")
    currency = Column(String, nullable=False, default="USD")
    date = Column(Date, nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    recurring_id = Column(Integer, ForeignKey("recurring_transactions.id"), nullable=True)

    user = relationship("User", back_populates="transactions")


class Budget(Base):
    __tablename__ = "budgets"

    id = Column(Integer, primary_key=True, index=True)
    amount = Column(Float, nullable=False, default=0)
    currency = Column(String, nullable=False, default="USD")
    month = Column(Integer, nullable=False)  # 1-12
    year = Column(Integer, nullable=False)  # e.g., 2026
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    user = relationship("User", back_populates="budgets")


class RecurringTransaction(Base):
    __tablename__ = "recurring_transactions"

    id = Column(Integer, primary_key=True, index=True)
    amount = Column(Float, nullable=False)
    description = Column(String, nullable=False)
    type = Column(String, nullable=False)
    category = Column(String, nullable=False, default="Other")
    currency = Column(String, nullable=False, default="USD")
    recurrence_type = Column(String, nullable=False)  # daily, weekly, monthly, yearly
    next_date = Column(Date, nullable=False)
    last_created = Column(Date, nullable=True)
    is_active = Column(Boolean, default=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    user = relationship("User", back_populates="recurring")


class SavingsGoal(Base):
    __tablename__ = "savings_goals"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    target_amount = Column(Float, nullable=False)
    current_amount = Column(Float, default=0)
    currency = Column(String, nullable=False, default="USD")
    deadline = Column(Date, nullable=True)
    category = Column(String, nullable=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    user = relationship("User", back_populates="goals")


class Debt(Base):
    __tablename__ = "debts"

    id = Column(Integer, primary_key=True, index=True)
    person_name = Column(String, nullable=False)
    amount = Column(Float, nullable=False)
    currency = Column(String, nullable=False, default="USD")
    description = Column(String, nullable=True)
    due_date = Column(Date, nullable=True)
    is_paid = Column(Boolean, default=False)
    is_owed_to_user = Column(Boolean, default=True)  # True = someone owes user, False = user owes someone
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    user = relationship("User", back_populates="debts")


class Token(Base):
    __tablename__ = "tokens"

    id = Column(Integer, primary_key=True, index=True)
    token = Column(String, unique=True, index=True, nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)