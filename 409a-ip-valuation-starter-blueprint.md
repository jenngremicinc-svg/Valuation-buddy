# Unified Corporate 409A & Universal IP Valuation Platform — Starter Implementation Blueprint

## 1. System Architecture Overview
- **Backend Quantitative & API Engine:** Python 3.12 + FastAPI + NumPy + SciPy + Decimal
- **Database:** PostgreSQL with Row-Level Security (RLS) and immutable `valuation_runs` snapshots
- **Frontend Portals:** Next.js (App Router) with dual user tracks:
  1. **Universal IP Portal ("IP for Anyone"):** Public lookup + guided valuation wizard + Stripe paywall
  2. **Corporate 409A & Governance Suite:** Multi-entity cap table sync + OPM/PWERM waterfall + Appraiser Sign-Off Portal (IRS Safe Harbor)

---

## 2. Complete PostgreSQL Database Schema (`schema.sql`)

```sql
CREATE TABLE organizations (
    org_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    tier VARCHAR(20) CHECK (tier IN ('INDIVIDUAL_IP', 'CORPORATE_409A', 'ENTERPRISE')),
    ein_tax_id VARCHAR(50),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE ip_assets (
    asset_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID REFERENCES organizations(org_id),
    asset_type VARCHAR(30) CHECK (asset_type IN ('PATENT', 'TRADEMARK', 'COPYRIGHT', 'SOFTWARE_TRADE_SECRET')),
    registry_number VARCHAR(100),
    jurisdiction VARCHAR(10) DEFAULT 'US',
    title TEXT NOT NULL,
    filing_date DATE,
    expiration_date DATE,
    metadata JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE share_classes (
    class_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID REFERENCES organizations(org_id),
    name VARCHAR(100) NOT NULL,
    security_type VARCHAR(30) CHECK (security_type IN ('COMMON', 'PREFERRED', 'SAFE', 'CONVERTIBLE_NOTE', 'WARRANT')),
    seniority_rank INT NOT NULL,
    liquidation_preference_multiple NUMERIC(5,2) DEFAULT 1.00,
    original_issue_price NUMERIC(18,6) NOT NULL,
    shares_authorized BIGINT,
    shares_issued BIGINT NOT NULL,
    is_participating BOOLEAN DEFAULT FALSE,
    participation_cap NUMERIC(18,2),
    conversion_ratio NUMERIC(10,4) DEFAULT 1.0000
);

CREATE TABLE valuation_runs (
    run_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id UUID REFERENCES organizations(org_id),
    parent_run_id UUID REFERENCES valuation_runs(run_id),
    valuation_type VARCHAR(30) CHECK (valuation_type IN ('STANDALONE_IP', '409A_EQUITY', 'ASC_805_PPA')),
    valuation_date DATE NOT NULL,
    status VARCHAR(25) CHECK (status IN ('DRAFT', 'APPRAISER_REVIEW', 'SIGNED_OFF', 'EXPIRED')),
    assumptions JSONB NOT NULL,
    results JSONB NOT NULL,
    appraiser_id UUID,
    signed_off_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
```

---

## 3. Full OPM Waterfall Engine (Including Participating Preferred Caps & Post-Money SAFEs)

```python
import numpy as np
from scipy.stats import norm
from dataclasses import dataclass
from typing import List, Dict, Optional

@dataclass
class SecurityTier:
    name: str
    security_type: str  # 'COMMON', 'PREFERRED', 'SAFE'
    seniority_rank: int  # 1 = highest seniority
    shares: float
    liq_pref_total: float
    is_participating: bool = False
    participation_cap_total: Optional[float] = None  # Total dollar cap (e.g., 2x or 3x)
    post_money_valuation_cap: Optional[float] = None  # For post-money SAFEs

def black_scholes_call(S: float, K: float, T: float, r: float, sigma: float) -> float:
    if K <= 0:
        return S
    if T <= 0 or sigma <= 0:
        return max(0.0, S - K)
    d1 = (np.log(S / K) + (r + 0.5 * sigma**2) * T) / (sigma * np.sqrt(T))
    d2 = d1 - sigma * np.sqrt(T)
    return float(S * norm.cdf(d1) - K * np.exp(-r * T) * norm.cdf(d2))

def calculate_chaffe_dlom(T: float, r: float, sigma: float) -> float:
    if T <= 0 or sigma <= 0:
        return 0.0
    d1 = (r + 0.5 * sigma**2) * T / (sigma * np.sqrt(T))
    d2 = d1 - sigma * np.sqrt(T)
    put_value = np.exp(-r * T) * norm.cdf(-d2) - norm.cdf(-d1)
    return float(min(max(put_value, 0.0), 0.65))

def normalize_post_money_safes(securities: List[SecurityTier]) -> List[SecurityTier]:
    """Converts post-money SAFEs into implied preferred share counts prior to OPM waterfall."""
    base_shares = sum(s.shares for s in securities if s.security_type in ('COMMON', 'PREFERRED'))
    total_safe_ownership = sum(
        (s.liq_pref_total / s.post_money_valuation_cap)
        for s in securities
        if s.security_type == 'SAFE' and s.post_money_valuation_cap and s.post_money_valuation_cap > 0
    )
    total_safe_ownership = min(total_safe_ownership, 0.95)
    implied_total_shares = base_shares / (1.0 - total_safe_ownership) if total_safe_ownership > 0 else base_shares

    normalized = []
    for s in securities:
        if s.security_type == 'SAFE' and s.post_money_valuation_cap:
            ownership_pct = s.liq_pref_total / s.post_money_valuation_cap
            safe_shares = implied_total_shares * ownership_pct
            normalized.append(SecurityTier(
                name=s.name,
                security_type='PREFERRED',
                seniority_rank=s.seniority_rank,
                shares=safe_shares,
                liq_pref_total=s.liq_pref_total,
                is_participating=False
            ))
        else:
            normalized.append(s)
    return normalized

def solve_advanced_opm(
    enterprise_value: float,
    securities: List[SecurityTier],
    time_to_liquidity: float,
    risk_free_rate: float,
    volatility: float
) -> Dict[str, float]:
    """
    Solves multi-tier OPM waterfall supporting:
    - Seniority tranches
    - Non-participating preferred conversion breakpoints
    - Participating preferred with dollar participation caps
    - Post-money SAFEs
    """
    norm_secs = normalize_post_money_safes(securities)
    total_common_shares = sum(s.shares for s in norm_secs if s.security_type == 'COMMON')
    total_all_shares = sum(s.shares for s in norm_secs)

    # 1. Build exact economic breakpoints
    breakpoints = {0.0}
    cumulative_pref = 0.0
    for s in sorted(norm_secs, key=lambda x: x.seniority_rank):
        if s.security_type == 'PREFERRED' and s.liq_pref_total > 0:
            cumulative_pref += s.liq_pref_total
            breakpoints.add(cumulative_pref)

    # Conversion & participation cap breakpoints
    for s in norm_secs:
        if s.security_type == 'PREFERRED' and s.shares > 0:
            if not s.is_participating:
                conv_ev = (s.liq_pref_total / s.shares) * total_all_shares
                if conv_ev > cumulative_pref:
                    breakpoints.add(conv_ev)
            elif s.participation_cap_total and s.participation_cap_total < float('inf'):
                remaining_cap = max(0.0, s.participation_cap_total - s.liq_pref_total)
                cap_hit_ev = cumulative_pref + (remaining_cap / (s.shares / total_all_shares))
                breakpoints.add(cap_hit_ev)
                full_conv_ev = (s.participation_cap_total / s.shares) * total_all_shares
                breakpoints.add(full_conv_ev)

    sorted_bp = sorted(breakpoints)
    dlom = calculate_chaffe_dlom(time_to_liquidity, risk_free_rate, volatility)

    # 2. Evaluate each tranche using Black-Scholes call spreads
    common_value = 0.0
    for i in range(len(sorted_bp)):
        k_low = sorted_bp[i]
        k_high = sorted_bp[i + 1] if i + 1 < len(sorted_bp) else None
        midpoint = (k_low + k_high) / 2.0 if k_high is not None else k_low * 1.25 + 1.0

        call_low = black_scholes_call(enterprise_value, k_low, time_to_liquidity, risk_free_rate, volatility)
        call_high = black_scholes_call(enterprise_value, k_high, time_to_liquidity, risk_free_rate, volatility) if k_high is not None else 0.0
        tranche_val = call_low - call_high

        if midpoint <= cumulative_pref:
            # Senior liquidation preferences absorb 100% of this tranche
            continue

        # Determine participating share pool at this tranche midpoint
        participating_shares = total_common_shares
        for s in norm_secs:
            if s.security_type == 'PREFERRED':
                pro_rata_payout = (s.shares / total_all_shares) * midpoint
                if s.is_participating:
                    if not s.participation_cap_total or (s.liq_pref_total + pro_rata_payout) < s.participation_cap_total:
                        participating_shares += s.shares
                    elif pro_rata_payout >= s.participation_cap_total:
                        participating_shares += s.shares
                else:
                    if pro_rata_payout >= s.liq_pref_total:
                        participating_shares += s.shares

        if participating_shares > 0:
            common_value += tranche_val * (total_common_shares / participating_shares)

    marketable_ps = common_value / total_common_shares if total_common_shares > 0 else 0.0
    final_409a_fmv = marketable_ps * (1.0 - dlom)

    return {
        "enterprise_value": round(enterprise_value, 2),
        "dlom_pct": round(dlom * 100, 2),
        "marketable_common_ps": round(marketable_ps, 4),
        "final_409a_common_fmv": round(final_409a_fmv, 4),
        "breakpoint_count": len(sorted_bp)
    }
```

---

## 4. USPTO PatentsView API Connector (`uspto_client.py`)

```python
import httpx
from typing import Dict, Any

PATENTSVIEW_ENDPOINT = "https://api.patentsview.org/patents/query"

async def fetch_uspto_patent_metadata(patent_number: str) -> Dict[str, Any]:
    """
    Fetches bibliographic metadata, dates, and citation counts from USPTO PatentsView API
    to auto-populate the 'IP for Anyone' intake wizard.
    """
    clean_num = "".join(ch for ch in patent_number if ch.isdigit())
    payload = {
        "q": {"patent_number": clean_num},
        "f": [
            "patent_number",
            "patent_title",
            "patent_date",
            "patent_abstract",
            "patent_num_cited_by_us_patents",
            "app_date",
            "assignee_organization",
            "cpc_subgroup_id"
        ]
    }
    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.post(PATENTSVIEW_ENDPOINT, json=payload)
        resp.raise_for_status()
        data = resp.json()

    patents = data.get("patents") or []
    if not patents:
        return {"found": False, "patent_number": clean_num}

    p = patents[0]
    return {
        "found": True,
        "patent_number": p.get("patent_number"),
        "title": p.get("patent_title"),
        "grant_date": p.get("patent_date"),
        "abstract": p.get("patent_abstract"),
        "forward_citations": p.get("patent_num_cited_by_us_patents", 0),
        "assignees": [a.get("assignee_organization") for a in p.get("assignees", []) if a.get("assignee_organization")],
        "cpc_codes": [c.get("cpc_subgroup_id") for c in p.get("cpcs", []) if c.get("cpc_subgroup_id")]
    }
```

---

## 5. IP Valuation Engine: Relief from Royalty & MPEEM (`ip_valuation.py`)

```python
from dataclasses import dataclass
from typing import List, Dict

@dataclass
class IPProjectionInput:
    projected_revenues: List[float]
    ebitda_margins: List[float]
    royalty_rate: float
    tax_rate: float
    wacc: float
    working_capital_charge_pct: float = 0.015
    fixed_asset_charge_pct: float = 0.020
    workforce_charge_pct: float = 0.025
    amortization_years: int = 15

def calculate_tab_factor(wacc: float, tax_rate: float, years: int = 15) -> float:
    if wacc <= 0 or tax_rate <= 0 or years <= 0:
        return 1.0
    annuity_factor = (1 - (1 + wacc) ** -years) / wacc
    pv_tax_shield = (tax_rate / years) * annuity_factor
    return 1.0 / (1.0 - pv_tax_shield)

def value_ip_relief_from_royalty(data: IPProjectionInput, include_tab: bool = True) -> Dict[str, float]:
    pv_royalties = 0.0
    for t, rev in enumerate(data.projected_revenues, start=1):
        after_tax_savings = (rev * data.royalty_rate) * (1.0 - data.tax_rate)
        pv_royalties += after_tax_savings * ((1.0 + data.wacc) ** -(t - 0.5))

    tab = calculate_tab_factor(data.wacc, data.tax_rate, data.amortization_years) if include_tab else 1.0
    return {
        "method": "Relief from Royalty",
        "pre_tab_pv": round(pv_royalties, 2),
        "tab_multiplier": round(tab, 4),
        "fair_value": round(pv_royalties * tab, 2)
    }

def value_ip_mpeem(data: IPProjectionInput, include_tab: bool = True) -> Dict[str, float]:
    pv_excess_earnings = 0.0
    total_cac_pct = data.working_capital_charge_pct + data.fixed_asset_charge_pct + data.workforce_charge_pct
    for t, (rev, margin) in enumerate(zip(data.projected_revenues, data.ebitda_margins), start=1):
        after_tax_op_inc = (rev * margin) * (1.0 - data.tax_rate)
        excess_earnings = max(0.0, after_tax_op_inc - (rev * total_cac_pct))
        pv_excess_earnings += excess_earnings * ((1.0 + data.wacc) ** -(t - 0.5))

    tab = calculate_tab_factor(data.wacc, data.tax_rate, data.amortization_years) if include_tab else 1.0
    return {
        "method": "MPEEM (Excess Earnings)",
        "pre_tab_pv": round(pv_excess_earnings, 2),
        "tab_multiplier": round(tab, 4),
        "fair_value": round(pv_excess_earnings * tab, 2)
    }
```
