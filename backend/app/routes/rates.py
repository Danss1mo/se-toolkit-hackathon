from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Dict
import httpx
from datetime import datetime
import os

router = APIRouter()

# Cache for exchange rates
_rates_cache = None
_cache_time = None
CACHE_DURATION = 300  # 5 minutes

SUPPORTED_CURRENCIES = ["USD", "EUR", "RUB", "GBP", "JPY", "KZT"]

# Fallback rates (approximate values when API is unavailable)
FALLBACK_RATES = {
    "USD": {"USD": 1.0, "EUR": 0.92, "RUB": 92.5, "GBP": 0.79, "JPY": 151.2, "KZT": 450.0},
    "EUR": {"USD": 1.09, "EUR": 1.0, "RUB": 100.5, "GBP": 0.86, "JPY": 164.3, "KZT": 489.0},
    "RUB": {"USD": 0.011, "EUR": 0.010, "RUB": 1.0, "GBP": 0.0085, "JPY": 1.63, "KZT": 4.87},
    "GBP": {"USD": 1.27, "EUR": 1.16, "RUB": 117.0, "GBP": 1.0, "JPY": 191.5, "KZT": 570.0},
    "JPY": {"USD": 0.0066, "EUR": 0.0061, "RUB": 0.61, "GBP": 0.0052, "JPY": 1.0, "KZT": 2.98},
    "KZT": {"USD": 0.0022, "EUR": 0.0020, "RUB": 0.21, "GBP": 0.0018, "JPY": 0.34, "KZT": 1.0}
}


class ExchangeRates(BaseModel):
    base: str
    date: str
    rates: Dict[str, float]
    last_update: str
    source: str = "api"


async def fetch_rates_from_api(base: str = "USD") -> dict:
    """Fetch exchange rates from multiple APIs with fallback"""

    # Try Open ER API (free, reliable)
    apis = [
        ("Open ER API", f"https://open.er-api.com/v6/latest/{base}"),
        ("ExchangeRate-API", f"https://api.exchangerate-api.com/v4/latest/{base}"),
        ("Frankfurter", f"https://api.frankfurter.app/latest?from={base}")
    ]

    for api_name, url in apis:
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                response = await client.get(url)

                if response.status_code != 200:
                    continue

                data = response.json()
                rates_data = data.get("rates", data)

                # Filter only supported currencies
                filtered_rates = {}
                for currency in SUPPORTED_CURRENCIES:
                    if currency == base:
                        filtered_rates[currency] = 1.0
                    elif currency in rates_data:
                        filtered_rates[currency] = rates_data[currency]
                    else:
                        filtered_rates[currency] = None

                return {
                    "base": base,
                    "date": datetime.now().strftime("%Y-%m-%d"),
                    "rates": filtered_rates,
                    "last_update": datetime.now().isoformat(),
                    "source": "api"
                }
        except Exception as e:
            print(f"{api_name} failed: {e}")
            continue

    raise Exception("All APIs unavailable")


def get_fallback_rates(base: str = "USD") -> dict:
    """Return fallback rates when API is unavailable"""
    if base in FALLBACK_RATES:
        rates = FALLBACK_RATES[base].copy()
    else:
        rates = FALLBACK_RATES["USD"].copy()

    return {
        "base": base,
        "date": datetime.now().strftime("%Y-%m-%d"),
        "rates": rates,
        "last_update": datetime.now().isoformat(),
        "source": "fallback"
    }


@router.get("/rates/", response_model=ExchangeRates)
async def get_exchange_rates(base: str = "USD"):
    """Get current exchange rates for supported currencies"""
    global _rates_cache, _cache_time

    # Check cache
    now = datetime.now()
    if _rates_cache and _cache_time:
        elapsed = (now - _cache_time).total_seconds()
        if elapsed < CACHE_DURATION and _rates_cache.get("base") == base:
            return _rates_cache

    # Fetch new rates
    try:
        rates_data = await fetch_rates_from_api(base)
        _rates_cache = rates_data
        _cache_time = now
        return rates_data
    except Exception as e:
        # Return cached data if available, even if expired
        if _rates_cache and _rates_cache.get("base") == base:
            return _rates_cache

        # Otherwise return fallback rates
        fallback = get_fallback_rates(base)
        _rates_cache = fallback
        _cache_time = now
        return fallback


@router.get("/rates/convert/")
async def convert_currency(amount: float, from_currency: str, to_currency: str):
    """Convert amount from one currency to another"""
    if from_currency not in SUPPORTED_CURRENCIES or to_currency not in SUPPORTED_CURRENCIES:
        raise HTTPException(status_code=400, detail="Unsupported currency")

    if from_currency == to_currency:
        return {"amount": amount, "from": from_currency, "to": to_currency, "rate": 1.0}

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            url = f"https://api.frankfurter.app/latest?from={from_currency}&to={to_currency}"
            response = await client.get(url)

            if response.status_code != 200:
                raise HTTPException(status_code=503, detail="Exchange rate API unavailable")

            data = response.json()
            rate = data["rates"][to_currency]
            converted_amount = amount * rate

            return {
                "amount": round(converted_amount, 2),
                "from": from_currency,
                "to": to_currency,
                "rate": rate
            }
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Conversion failed: {str(e)}")