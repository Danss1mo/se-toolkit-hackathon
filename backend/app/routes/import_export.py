from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func
from datetime import datetime
from typing import List
import csv
import io

from ..database import get_db
from ..models import Transaction
from ..schemas import ImportResult, CSVPreview, TransactionCreate

router = APIRouter()


@router.post("/import/csv/")
async def import_csv(
    file_content: str,
    has_header: bool = True,
    db: Session = Depends(get_db)
):
    """Import transactions from CSV string"""
    try:
        reader = csv.reader(io.StringIO(file_content))
        rows = list(reader)

        if has_header and len(rows) > 0:
            rows = rows[1:]

        added = 0
        skipped = 0
        errors = []

        for row in rows:
            try:
                if len(row) < 4:
                    errors.append(f"Row {rows.index(row) + 1}: Not enough columns")
                    skipped += 1
                    continue

                # Expected: date, amount, description, type, [category], [currency]
                date_str = row[0].strip()
                amount = float(row[1].strip())
                description = row[2].strip()
                trans_type = row[3].strip().lower()
                category = row[4].strip() if len(row) > 4 else "Other"
                currency = row[5].strip() if len(row) > 5 else "USD"

                # Validate type
                if trans_type not in ["income", "expense"]:
                    errors.append(f"Row {rows.index(row) + 1}: Invalid type '{trans_type}'")
                    skipped += 1
                    continue

                # Parse date
                try:
                    parsed_date = datetime.strptime(date_str, "%Y-%m-%d").date()
                except:
                    try:
                        parsed_date = datetime.strptime(date_str, "%d.%m.%Y").date()
                    except:
                        errors.append(f"Row {rows.index(row) + 1}: Invalid date format '{date_str}'")
                        skipped += 1
                        continue

                # Check for duplicates
                existing = db.query(Transaction).filter(
                    Transaction.date == parsed_date,
                    Transaction.amount == amount,
                    Transaction.description == description
                ).first()

                if existing:
                    skipped += 1
                    continue

                # Create transaction
                transaction = Transaction(
                    amount=amount,
                    description=description,
                    type=trans_type,
                    category=category,
                    currency=currency,
                    date=parsed_date
                )
                db.add(transaction)
                added += 1

            except Exception as e:
                errors.append(f"Row {rows.index(row) + 1}: {str(e)}")
                skipped += 1

        db.commit()

        return ImportResult(added=added, skipped=skipped, errors=errors)

    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Import failed: {str(e)}")


@router.get("/import/preview/")
def preview_csv(
    file_content: str,
    has_header: bool = True,
    db: Session = Depends(get_db)
):
    """Preview CSV import before confirming"""
    try:
        reader = csv.reader(io.StringIO(file_content))
        rows = list(reader)

        if has_header and len(rows) > 0:
            rows = rows[1:]

        transactions = []
        duplicates = 0

        for row in rows:
            if len(row) < 4:
                continue

            try:
                date_str = row[0].strip()
                amount = float(row[1].strip())
                description = row[2].strip()
                trans_type = row[3].strip().lower()
                category = row[4].strip() if len(row) > 4 else "Other"
                currency = row[5].strip() if len(row) > 5 else "USD"

                # Parse date
                try:
                    parsed_date = datetime.strptime(date_str, "%Y-%m-%d").date()
                except:
                    try:
                        parsed_date = datetime.strptime(date_str, "%d.%m.%Y").date()
                    except:
                        continue

                # Check for duplicates
                existing = db.query(Transaction).filter(
                    Transaction.date == parsed_date,
                    Transaction.amount == amount,
                    Transaction.description == description
                ).first()

                if existing:
                    duplicates += 1
                    continue

                transactions.append(TransactionCreate(
                    amount=amount,
                    description=description,
                    type=trans_type,
                    category=category,
                    currency=currency,
                    date=parsed_date
                ))

            except:
                continue

        return CSVPreview(transactions=transactions, duplicates=duplicates)

    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Preview failed: {str(e)}")


@router.get("/transactions/export/")
def export_transactions(db: Session = Depends(get_db)):
    transactions = db.query(Transaction).order_by(Transaction.date.desc()).all()

    output = io.StringIO()
    writer = csv.writer(output)

    writer.writerow(["ID", "Date", "Type", "Category", "Currency", "Description", "Amount"])

    for t in transactions:
        writer.writerow([t.id, t.date, t.type, t.category, t.currency or 'USD', t.description, t.amount])

    output.seek(0)
    return {"csv": output.getvalue()}