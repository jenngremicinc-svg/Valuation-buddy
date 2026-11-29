"""
ASC 718 Stock-Based Compensation Expense & Amortization Engine
Calculates grant-date Black-Scholes-Merton (BSM) fair value and generates
monthly GAAP expense amortization schedules (Straight-Line & Graded/FIN 28).
"""
import numpy as np
from scipy.stats import norm
from dataclasses import dataclass
from datetime import date
from dateutil.relativedelta import relativedelta
from typing import List, Dict, Literal


@dataclass
class OptionGrantInput:
    grant_id: str
    employee_name: str
    grant_date: date
    vesting_start_date: date
    shares_granted: int
    strike_price: float          # Set via 409A FMV on grant date
    grant_date_fmv: float        # 409A Common Stock FMV
    expected_term_years: float   # Simplified Method (SAB 107) or historical
    risk_free_rate: float        # U.S. Treasury yield matching expected term
    volatility: float            # Peer group / historical volatility
    dividend_yield: float = 0.0
    forfeiture_rate: float = 0.0 # Annualized estimated forfeiture rate
    vesting_months: int = 48
    cliff_months: int = 12
    attribution_method: Literal["STRAIGHT_LINE", "GRADED_FIN28"] = "STRAIGHT_LINE"


def calculate_bsm_grant_fair_value(grant: OptionGrantInput) -> float:
    """Calculates ASC 718 grant-date fair value per option using Black-Scholes-Merton."""
    S = grant.grant_date_fmv
    K = grant.strike_price
    T = grant.expected_term_years
    r = grant.risk_free_rate
    q = grant.dividend_yield
    sigma = grant.volatility

    if T <= 0 or sigma <= 0:
        return max(0.0, S - K)

    d1 = (np.log(S / K) + (r - q + 0.5 * sigma**2) * T) / (sigma * np.sqrt(T))
    d2 = d1 - sigma * np.sqrt(T)

    bsm_value = S * np.exp(-q * T) * norm.cdf(d1) - K * np.exp(-r * T) * norm.cdf(d2)
    return round(float(bsm_value), 4)


def generate_asc718_schedule(grant: OptionGrantInput) -> Dict:
    """
    Generates a monthly GAAP stock-based compensation amortization schedule
    under ASC 718 (Straight-Line vs. FIN 28 Graded Vesting attribution).
    """
    fair_value_per_option = calculate_bsm_grant_fair_value(grant)
    gross_grant_value = fair_value_per_option * grant.shares_granted

    # Apply estimated forfeiture adjustment
    expected_vested_factor = (1.0 - grant.forfeiture_rate) ** (grant.vesting_months / 12.0)
    net_recognisable_cost = gross_grant_value * expected_vested_factor

    schedule: List[Dict] = []
    cumulative_expense = 0.0

    if grant.attribution_method == "STRAIGHT_LINE":
        monthly_expense = net_recognisable_cost / grant.vesting_months
        for m in range(1, grant.vesting_months + 1):
            period_date = grant.vesting_start_date + relativedelta(months=m)
            expense = round(monthly_expense, 2)
            if m == grant.vesting_months:
                expense = round(net_recognisable_cost - cumulative_expense, 2)
            cumulative_expense = round(cumulative_expense + expense, 2)
            schedule.append({
                "period_month": m,
                "period_end": period_date.isoformat(),
                "monthly_expense": expense,
                "cumulative_expense": cumulative_expense,
                "unrecognized_cost": round(max(0.0, net_recognisable_cost - cumulative_expense), 2),
            })
    else:
        # FIN 28 Graded Attribution: treats each vesting tranche as a separate award
        tranches = []
        if grant.cliff_months > 0:
            cliff_shares = grant.shares_granted * (grant.cliff_months / grant.vesting_months)
            tranches.append((grant.cliff_months, cliff_shares))
        remaining_months = grant.vesting_months - grant.cliff_months
        if remaining_months > 0:
            monthly_shares = (grant.shares_granted * (remaining_months / grant.vesting_months)) / remaining_months
            for m in range(grant.cliff_months + 1, grant.vesting_months + 1):
                tranches.append((m, monthly_shares))

        for m in range(1, grant.vesting_months + 1):
            period_date = grant.vesting_start_date + relativedelta(months=m)
            period_exp = 0.0
            for vest_month, tranche_shares in tranches:
                if m <= vest_month:
                    tranche_cost = (tranche_shares / grant.shares_granted) * net_recognisable_cost
                    period_exp += tranche_cost / vest_month
            expense = round(period_exp, 2)
            if m == grant.vesting_months:
                expense = round(net_recognisable_cost - cumulative_expense, 2)
            cumulative_expense = round(cumulative_expense + expense, 2)
            schedule.append({
                "period_month": m,
                "period_end": period_date.isoformat(),
                "monthly_expense": expense,
                "cumulative_expense": cumulative_expense,
                "unrecognized_cost": round(max(0.0, net_recognisable_cost - cumulative_expense), 2),
            })

    return {
        "grant_id": grant.grant_id,
        "employee_name": grant.employee_name,
        "bsm_fair_value_per_option": fair_value_per_option,
        "gross_grant_fair_value": round(gross_grant_value, 2),
        "net_recognizable_cost": round(net_recognisable_cost, 2),
        "attribution_method": grant.attribution_method,
        "schedule": schedule,
    }
