from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Optional, List
import httpx
from datetime import datetime

from ..routes.auth import require_user, User

router = APIRouter()


class ReceiptQRData(BaseModel):
    qr_text: str


class ReceiptItem(BaseModel):
    name: str
    price: float
    quantity: float
    total: float


class ReceiptInfo(BaseModel):
    store_name: str
    store_inn: Optional[str] = None
    date: str
    total: float
    items: List[ReceiptItem] = []


class ReceiptParseResult(BaseModel):
    success: bool
    receipt: Optional[ReceiptInfo] = None
    error: Optional[str] = None


@router.post("/receipt/parse", response_model=ReceiptParseResult)
async def parse_receipt_qr(
    data: ReceiptQRData,
    user: User = Depends(require_user)
):
    """
    Parse QR code from Russian fiscal receipt and fetch details.
    QR format: t=20260326T1655&s=946.92&fn=7384440800309013&i=56110&fp=1600237613&n=1
    """
    try:
        # Parse QR code parameters
        params = {}
        for pair in data.qr_text.split('&'):
            if '=' in pair:
                key, value = pair.split('=', 1)
                params[key.strip()] = value.strip()

        # Extract required fields
        t = params.get('t', '')  # Date/time
        s = params.get('s', '')  # Sum
        fn = params.get('fn', '')  # Fiscal number
        i = params.get('i', '')  # Receipt number
        fp = params.get('fp', '')  # Fiscal sign
        n = params.get('n', '1')  # Operation type

        if not all([t, s, fn, i, fp]):
            # Just return parsed amount without full receipt
            total = float(s.replace(',', '.')) if s else 0
            return ReceiptParseResult(
                success=True,
                receipt=ReceiptInfo(
                    store_name="Магазин",
                    date=datetime.now().strftime("%Y-%m-%d"),
                    total=total,
                    items=[]
                )
            )

        total = float(s.replace(',', '.'))

        # Parse date from QR code (format: YYYYMMDDTHHMM)
        date_str = datetime.now().strftime("%Y-%m-%d")
        if t:
            try:
                # Format: 20260326T1655
                date_part = t.split('T')[0] if 'T' in t else t[:8]
                date_str = f"{date_part[:4]}-{date_part[4:6]}-{date_part[6:8]}"
            except:
                pass

        # Try to fetch receipt details from FNS API
        receipt_details = await fetch_receipt_from_fns(fn, i, fp, t, s, n)

        if receipt_details:
            return ReceiptParseResult(
                success=True,
                receipt=receipt_details
            )

        # Fallback: return just the total
        return ReceiptParseResult(
            success=True,
            receipt=ReceiptInfo(
                store_name="Магазин",
                date=date_str,
                total=total,
                items=[]
            )
        )

    except Exception as e:
        return ReceiptParseResult(
            success=False,
            error=str(e)
        )


async def fetch_receipt_from_fns(fn: str, i: str, fp: str, t: str, s: str, n: str) -> Optional[ReceiptInfo]:
    """
    Try to fetch receipt details from FNS API.
    Uses the official Russian tax service API.
    """
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            # FNS API endpoint for receipt details
            url = "https://irkktax.nalog.ru/irkktax/no-forms/fns765/receipts"

            # Build query parameters
            params = {
                "fn": fn,
                "fd": i,  # Fiscal document number
                "fp": fp,
                "s": s,
                "t": t.split('T')[0] if 'T' in t else t[:8],  # Date only
                "n": n
            }

            headers = {
                "Accept": "application/json",
                "User-Agent": "BudgetTracker/1.0"
            }

            response = await client.get(url, params=params, headers=headers)

            if response.status_code == 200:
                data = response.json()
                return parse_fns_response(data)

            # If FNS fails, try alternative parsing
            return None

    except Exception as e:
        print(f"FNS API error: {e}")
        return None


def parse_fns_response(data: dict) -> Optional[ReceiptInfo]:
    """Parse response from FNS API."""
    try:
        if not data:
            return None

        # Extract store info
        store_name = data.get("user", "") or data.get("userInn", "Магазин")

        # Extract date
        date_str = data.get("dateTime", "")
        if date_str:
            try:
                dt = datetime.fromisoformat(date_str.replace('Z', '+00:00'))
                date_str = dt.strftime("%Y-%m-%d")
            except:
                date_str = datetime.now().strftime("%Y-%m-%d")
        else:
            date_str = datetime.now().strftime("%Y-%m-%d")

        # Extract total
        total = float(data.get("totalSum", 0)) / 100  # FNS returns in kopecks

        # Extract items
        items = []
        for item in data.get("items", []):
            name = item.get("name", "Товар")
            price = float(item.get("price", 0)) / 100
            quantity = float(item.get("quantity", 1))
            item_total = float(item.get("sum", 0)) / 100

            items.append(ReceiptItem(
                name=name,
                price=price,
                quantity=quantity,
                total=item_total if item_total > 0 else price * quantity
            ))

        return ReceiptInfo(
            store_name=store_name,
            store_inn=data.get("userInn"),
            date=date_str,
            total=total if total > 0 else sum(item.total for item in items),
            items=items
        )

    except Exception as e:
        print(f"Error parsing FNS response: {e}")
        return None