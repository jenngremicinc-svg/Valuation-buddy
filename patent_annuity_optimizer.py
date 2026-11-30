from datetime import date
from pydantic import BaseModel, Field

# Versioned Statutory Fee Schedule (USD Equivalent)
FEE_SCHEDULES = {
    "USPTO": {
        3.5: {"micro": 400, "small": 800, "large": 2000},
        7.5: {"micro": 752, "small": 1504, "large": 3760},
        11.5: {"micro": 1540, "small": 3080, "large": 7700},
    },
    "EPO": {
        3: {"micro": 530, "small": 530, "large": 530},
        4: {"micro": 660, "small": 660, "large": 660},
        5: {"micro": 925, "small": 925, "large": 925},
        10: {"micro": 1775, "small": 1775, "large": 1775},
    },
}


class PatentAsset(BaseModel):
    patent_number: str
    jurisdiction: str = Field(..., pattern="^(USPTO|EPO)$")
    entity_size: str = Field(default="small", pattern="^(micro|small|large)$")
    grant_date: date
    next_due_date: date
    annuity_year: float
    estimated_commercial_npv_usd: float = Field(..., ge=0.0)
    core_product_blocking: bool = Field(default=False)


def optimize_portfolio(payload: dict) -> dict:
    today = date.today()
    assets = [PatentAsset(**p) for p in payload.get("patents", [])]
    recommendations = []
    total_renew_cost = 0.0
    total_saved_by_abandonment = 0.0

    for asset in assets:
        jurisdiction_table = FEE_SCHEDULES.get(asset.jurisdiction, {})
        year_fees = jurisdiction_table.get(asset.annuity_year)
        fee_usd = year_fees[asset.entity_size] if year_fees else 1500.0

        days_until_due = (asset.next_due_date - today).days
        in_grace_period = days_until_due < 0
        surcharge_usd = round(fee_usd * 0.50, 2) if in_grace_period else 0.0
        total_due_usd = round(fee_usd + surcharge_usd, 2)

        roi_ratio = (asset.estimated_commercial_npv_usd / total_due_usd) if total_due_usd > 0 else 0.0

        if asset.core_product_blocking or roi_ratio >= 3.0:
            action = "RENEW"
            total_renew_cost += total_due_usd
        else:
            action = "REVIEW_FOR_ABANDONMENT"
            total_saved_by_abandonment += total_due_usd

        recommendations.append({
            "patent_number": asset.patent_number,
            "jurisdiction": asset.jurisdiction,
            "days_until_due": days_until_due,
            "in_grace_period": in_grace_period,
            "total_due_usd": total_due_usd,
            "roi_ratio": round(roi_ratio, 2),
            "recommendation": action,
        })

    return {
        "portfolio_count": len(assets),
        "total_recommended_spend_usd": round(total_renew_cost, 2),
        "potential_savings_usd": round(total_saved_by_abandonment, 2),
        "assets": recommendations,
    }
