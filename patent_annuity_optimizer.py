"""
USPTO Patent Maintenance Fee & Annuity "Pay vs. Abandon" ROI Optimizer
Compares official USPTO 3.5-, 7.5-, and 11.5-year maintenance fees (Large, Small, Micro Entity)
against remaining discounted cash flows (DCF / Relief from Royalty) to guide portfolio decisions.
"""
from dataclasses import dataclass
from typing import List, Dict, Literal

# Official USPTO Utility Patent Maintenance Fees (37 CFR 1.20(e)-(g), current schedule)
USPTO_MAINTENANCE_FEES: Dict[str, Dict[float, float]] = {
    "LARGE": {
        3.5: 2150.00,
        7.5: 4040.00,
        11.5: 8280.00,
    },
    "SMALL": {
        # 60% discount under 37 CFR 1.27
        3.5: 860.00,
        7.5: 1616.00,
        11.5: 3312.00,
    },
    "MICRO": {
        # 80% discount under 37 CFR 1.29
        3.5: 430.00,
        7.5: 808.00,
        11.5: 1656.00,
    },
}


@dataclass
class PatentAnnuityInput:
    patent_number: str
    entity_size: Literal["LARGE", "SMALL", "MICRO"]
    years_since_grant: float
    remaining_patent_term_years: float
    projected_annual_cash_flows: List[float]  # Net after-tax royalty savings or IP cash flow
    wacc: float = 0.14
    annual_docket_counsel_overhead: float = 350.0


def evaluate_patent_maintenance_roi(data: PatentAnnuityInput) -> Dict:
    """
    Calculates remaining Net Present Value (NPV) of the patent net of upcoming USPTO
    maintenance fees and outputs a Pay vs. Abandon recommendation.
    """
    fee_table = USPTO_MAINTENANCE_FEES[data.entity_size]
    milestones = [3.5, 7.5, 11.5]

    upcoming_fees = []
    pv_total_fees = 0.0
    next_due_fee = 0.0
    next_due_milestone = None

    for m in milestones:
        if m >= data.years_since_grant:
            years_until_due = max(0.0, m - data.years_since_grant)
            gov_fee = fee_table[m]
            total_outflow = gov_fee + data.annual_docket_counsel_overhead
            pv_fee = total_outflow / ((1.0 + data.wacc) ** years_until_due)
            pv_total_fees += pv_fee

            if next_due_milestone is None:
                next_due_milestone = m
                next_due_fee = total_outflow

            upcoming_fees.append({
                "milestone_year": m,
                "years_until_due": round(years_until_due, 2),
                "uspto_fee": gov_fee,
                "counsel_overhead": data.annual_docket_counsel_overhead,
                "present_value_cost": round(pv_fee, 2),
            })

    # Discount remaining projected IP cash flows
    pv_ip_inflows = 0.0
    horizon = min(len(data.projected_annual_cash_flows), int(round(data.remaining_patent_term_years)))
    for t in range(1, horizon + 1):
        cf = data.projected_annual_cash_flows[t - 1]
        pv_ip_inflows += cf / ((1.0 + data.wacc) ** (t - 0.5))

    net_patent_npv = pv_ip_inflows - pv_total_fees
    roi_multiple = round(pv_ip_inflows / pv_total_fees, 2) if pv_total_fees > 0 else float("inf")

    if net_patent_npv > next_due_fee * 2.0:
        decision = "PAY_AND_RETAIN"
        rationale = "Projected discounted IP cash flows exceed remaining maintenance obligations by >2x."
    elif net_patent_npv > 0:
        decision = "PAY_WITH_REVIEW"
        rationale = "Positive net present value, though margin over maintenance fees is modest; verify licensing pipeline."
    else:
        decision = "ABANDON_OR_OUT_LICENSE"
        rationale = "Present value of remaining USPTO maintenance fees exceeds projected IP economic benefit."

    return {
        "patent_number": data.patent_number,
        "entity_size": data.entity_size,
        "next_due_milestone_year": next_due_milestone,
        "next_due_total_cost": round(next_due_fee, 2),
        "pv_remaining_ip_cash_flows": round(pv_ip_inflows, 2),
        "pv_remaining_maintenance_costs": round(pv_total_fees, 2),
        "net_patent_npv": round(net_patent_npv, 2),
        "maintenance_roi_multiple": roi_multiple,
        "recommendation": decision,
        "rationale": rationale,
        "upcoming_schedule": upcoming_fees,
    }
