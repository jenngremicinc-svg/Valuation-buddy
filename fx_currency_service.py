from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from pydantic import BaseModel, Field

# Baseline institutional spot rates (1 unit of Foreign Currency -> USD)
# In production, populate or override via your ECB / Federal Reserve H.10 feed
DEFAULT_GRANT_DATE_RATES_TO_USD: dict[str, Decimal] = {
    "USD": Decimal("1.000000"),
    "EUR": Decimal("1.085000"),
    "GBP": Decimal("1.272000"),
    "CAD": Decimal("0.728000"),
    "AUD": Decimal("0.654000"),
    "SGD": Decimal("0.746000"),
    "INR": Decimal("0.011900"),
    "JPY": Decimal("0.006700"),
}


class FXConversionRequest(BaseModel):
    amount: float = Field(..., ge=0.0)
    source_currency: str = Field(..., min_length=3, max_length=3)
    target_currency: str = Field(default="USD", min_length=3, max_length=3)
    effective_date: date
    override_spot_rate: float | None = Field(default=None, gt=0.0)


def convert_to_reporting_currency(req: FXConversionRequest) -> dict:
    src = req.source_currency.upper()
    tgt = req.target_currency.upper()

    if src == tgt:
        return {
            "original_amount": round(req.amount, 4),
            "source_currency": src,
            "converted_amount": round(req.amount, 4),
            "target_currency": tgt,
            "applied_fx_rate": 1.0,
            "effective_date": req.effective_date.isoformat(),
            "rate_source": "IDENTITY",
        }

    if req.override_spot_rate is not None:
        rate = Decimal(str(req.override_spot_rate))
        rate_source = "MANUAL_AUDIT_OVERRIDE"
    else:
        if src not in DEFAULT_GRANT_DATE_RATES_TO_USD or tgt not in DEFAULT_GRANT_DATE_RATES_TO_USD:
            raise ValueError(f"Unsupported currency pair: {src}/{tgt}")
        src_to_usd = DEFAULT_GRANT_DATE_RATES_TO_USD[src]
        tgt_to_usd = DEFAULT_GRANT_DATE_RATES_TO_USD[tgt]
        rate = (src_to_usd / tgt_to_usd).quantize(Decimal("0.000001"), rounding=ROUND_HALF_UP)
        rate_source = "TREASURY_REFERENCE_TABLE"

    converted = (Decimal(str(req.amount)) * rate).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)

    return {
        "original_amount": round(req.amount, 4),
        "source_currency": src,
        "converted_amount": float(converted),
        "target_currency": tgt,
        "applied_fx_rate": float(rate),
        "effective_date": req.effective_date.isoformat(),
        "rate_source": rate_source,
    }
