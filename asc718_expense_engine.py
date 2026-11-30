import math
from datetime import date
from dateutil.relativedelta import relativedelta
from scipy.stats import norm
from pydantic import BaseModel, Field
from fx_currency_service import FXConversionRequest, convert_to_reporting_currency


class GrantInput(BaseModel):
    grant_id: str
    employee_id: str
    grant_date: date
    vesting_start_date: date
    shares: int = Field(..., gt=0)
    exercise_price: float = Field(..., ge=0.0)
    stock_fmv_at_grant: float = Field(..., gt=0.0)
    expected_term_years: float = Field(..., gt=0.1, le=15.0)
    volatility: float = Field(..., gt=0.01, le=3.0)
    risk_free_rate: float = Field(..., ge=0.0, le=0.25)
    dividend_yield: float = Field(default=0.0, ge=0.0, le=0.20)
    vesting_months: int = Field(default=48, ge=1, le=120)
    cliff_months: int = Field(default=12, ge=0, le=60)
    forfeiture_rate: float = Field(default=0.05, ge=0.0, le=0.50)
    method: str = Field(default="straight_line", pattern="^(straight_line|graded)$")
    currency: str = Field(default="USD", min_length=3, max_length=3)
    fx_rate_to_usd: float | None = Field(default=None, gt=0.0)


def normalize_grant_to_usd(grant_dict: dict) -> dict:
    currency = grant_dict.get("currency", "USD").upper()
    if currency == "USD":
        return grant_dict

    raw_date = grant_dict["grant_date"]
    g_date = date.fromisoformat(raw_date) if isinstance(raw_date, str) else raw_date
    override = grant_dict.get("fx_rate_to_usd")

    strike_fx = convert_to_reporting_currency(
        FXConversionRequest(
            amount=grant_dict["exercise_price"],
            source_currency=currency,
            effective_date=g_date,
            override_spot_rate=override,
        )
    )
    fmv_fx = convert_to_reporting_currency(
        FXConversionRequest(
            amount=grant_dict["stock_fmv_at_grant"],
            source_currency=currency,
            effective_date=g_date,
            override_spot_rate=override,
        )
    )

    normalized = dict(grant_dict)
    normalized["exercise_price"] = strike_fx["converted_amount"]
    normalized["stock_fmv_at_grant"] = fmv_fx["converted_amount"]
    normalized["fx_audit_metadata"] = {
        "original_currency": currency,
        "applied_fx_rate": strike_fx["applied_fx_rate"],
        "rate_source": strike_fx["rate_source"],
    }
    return normalized


def black_scholes_call(S: float, K: float, T: float, r: float, sigma: float, q: float = 0.0) -> float:
    """Computes GAAP ASC 718 grant-date fair value per option via Black-Scholes-Merton."""
    if K == 0.0:
        return round(S * math.exp(-q * T), 6)
    d1 = (math.log(S / K) + (r - q + 0.5 * sigma ** 2) * T) / (sigma * math.sqrt(T))
    d2 = d1 - sigma * math.sqrt(T)
    call_price = S * math.exp(-q * T) * norm.cdf(d1) - K * math.exp(-r * T) * norm.cdf(d2)
    return round(max(call_price, 0.0), 6)


def calculate_expense_schedule(payload: dict) -> dict:
    normalized_grants = [normalize_grant_to_usd(g) for g in payload.get("grants", [])]
    grants = [GrantInput(**g) for g in normalized_grants]
    monthly_ledger: dict[str, float] = {}
    grant_summaries = []

    for idx, g in enumerate(grants):
        fair_value_per_share = black_scholes_call(
            S=g.stock_fmv_at_grant,
            K=g.exercise_price,
            T=g.expected_term_years,
            r=g.risk_free_rate,
            sigma=g.volatility,
            q=g.dividend_yield,
        )
        gross_value = fair_value_per_share * g.shares
        net_recognized_value = gross_value * (1.0 - g.forfeiture_rate)

        tranches = []
        if g.cliff_months > 0:
            cliff_shares = g.shares * (g.cliff_months / g.vesting_months)
            tranches.append((g.cliff_months, cliff_shares))
            remaining_months = g.vesting_months - g.cliff_months
            if remaining_months > 0:
                monthly_shares = (g.shares - cliff_shares) / remaining_months
                for m in range(g.cliff_months + 1, g.vesting_months + 1):
                    tranches.append((m, monthly_shares))
        else:
            monthly_shares = g.shares / g.vesting_months
            for m in range(1, g.vesting_months + 1):
                tranches.append((m, monthly_shares))

        if g.method == "straight_line":
            monthly_expense = net_recognized_value / g.vesting_months
            for m in range(g.vesting_months):
                period_key = (g.vesting_start_date + relativedelta(months=m)).strftime("%Y-%m")
                monthly_ledger[period_key] = round(monthly_ledger.get(period_key, 0.0) + monthly_expense, 2)
        else:
            for tranche_months, t_shares in tranches:
                tranche_value = (t_shares / g.shares) * net_recognized_value
                per_month = tranche_value / tranche_months
                for m in range(tranche_months):
                    period_key = (g.vesting_start_date + relativedelta(months=m)).strftime("%Y-%m")
                    monthly_ledger[period_key] = round(monthly_ledger.get(period_key, 0.0) + per_month, 2)

        summary = {
            "grant_id": g.grant_id,
            "fair_value_per_share": round(fair_value_per_share, 4),
            "gross_grant_value": round(gross_value, 2),
            "net_amortizable_expense": round(net_recognized_value, 2),
        }
        if "fx_audit_metadata" in normalized_grants[idx]:
            summary["fx_audit_metadata"] = normalized_grants[idx]["fx_audit_metadata"]
        grant_summaries.append(summary)

    sorted_ledger = [{"period": k, "expense_usd": v} for k, v in sorted(monthly_ledger.items())]
    return {
        "total_net_expense_usd": round(sum(s["net_amortizable_expense"] for s in grant_summaries), 2),
        "grant_summaries": grant_summaries,
        "monthly_journal_schedule": sorted_ledger,
    }
