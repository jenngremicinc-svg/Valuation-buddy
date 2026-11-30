from datetime import date
from unittest.mock import patch
from asc718_expense_engine import black_scholes_call, calculate_expense_schedule
from board_resolution_and_3921 import generate_filings
from patent_annuity_optimizer import optimize_portfolio


def test_black_scholes_known_benchmark():
    # Standard benchmark: S=100, K=100, T=1.0, r=0.05, sigma=0.20 -> ~10.4506
    price = black_scholes_call(S=100.0, K=100.0, T=1.0, r=0.05, sigma=0.20)
    assert abs(price - 10.4506) < 0.001


def test_asc718_straight_line_reconciliation():
    payload = {
        "grants": [
            {
                "grant_id": "G-001",
                "employee_id": "EMP-10",
                "grant_date": "2026-01-01",
                "vesting_start_date": "2026-01-01",
                "shares": 10000,
                "exercise_price": 1.25,
                "stock_fmv_at_grant": 1.25,
                "expected_term_years": 6.0,
                "volatility": 0.55,
                "risk_free_rate": 0.042,
                "vesting_months": 48,
                "cliff_months": 12,
                "forfeiture_rate": 0.0,
                "method": "straight_line",
            }
        ]
    }
    res = calculate_expense_schedule(payload)
    ledger_sum = round(sum(item["expense_usd"] for item in res["monthly_journal_schedule"]), 2)
    assert len(res["monthly_journal_schedule"]) == 48
    assert abs(ledger_sum - res["total_net_expense_usd"]) < 0.05


@patch("board_resolution_and_3921.encrypt_pii", return_value="MOCK_KMS_CIPHERTEXT")
def test_form_3921_pii_masking_and_spread(mock_encrypt):
    payload = {
        "tax_year": 2026,
        "corporation_ein": "88-1234567",
        "corporation_name": "ValuBridge Inc.",
        "approved_409a_fmv": 2.40,
        "grants": [
            {
                "employee_name": "Jane Doe",
                "employee_ssn": "123-45-6789",
                "employee_address": "100 Main St, Reno, NV 89501",
                "grant_date": "2025-02-01",
                "exercise_date": "2026-06-15",
                "exercise_price_per_share": 1.00,
                "fmv_per_share_at_exercise": 3.50,
                "shares_transferred": 2000,
            }
        ],
    }
    res = generate_filings(payload)
    form = res["forms"][0]
    assert form["recipient_ssn_masked"] == "***-**-6789"
    assert "123-45-6789" not in str(res)
    assert form["amt_preference_spread_usd"] == 5000.00


def test_patent_annuity_optimizer():
    payload = {
        "patents": [
            {
                "patent_number": "US11999001B2",
                "jurisdiction": "USPTO",
                "entity_size": "small",
                "grant_date": "2023-01-10",
                "next_due_date": "2026-12-20",
                "annuity_year": 3.5,
                "estimated_commercial_npv_usd": 250000.0,
                "core_product_blocking": True,
            },
            {
                "patent_number": "US10888002B1",
                "jurisdiction": "USPTO",
                "entity_size": "small",
                "grant_date": "2019-01-10",
                "next_due_date": "2026-12-20",
                "annuity_year": 7.5,
                "estimated_commercial_npv_usd": 1000.0,
                "core_product_blocking": False,
            },
        ]
    }
    res = optimize_portfolio(payload)
    assert res["total_recommended_spend_usd"] == 800.0
    assert res["potential_savings_usd"] == 1504.0


def test_fx_grant_date_conversion():
    from fx_currency_service import FXConversionRequest, convert_to_reporting_currency

    res = convert_to_reporting_currency(
        FXConversionRequest(
            amount=1000.0,
            source_currency="EUR",
            target_currency="USD",
            effective_date=date(2026, 6, 1),
        )
    )
    assert res["converted_amount"] == 1085.0
    assert res["applied_fx_rate"] == 1.085


def test_409a_pdf_generation():
    from pdf_report_generator import build_409a_board_package_pdf

    pdf_data = build_409a_board_package_pdf(
        org_name="ValuBridge Inc.",
        valuation_date="2026-11-30",
        common_fmv_per_share=2.45,
        enterprise_value=35000000.0,
        volatility=0.55,
        risk_free_rate=0.042,
        time_to_liquidity_years=4.5,
        dlom_percentage=0.25,
        methodology="OPM Backsolve + Finnerty DLOM",
        audit_hash="a" * 64,
        resolution_text="RESOLVED, that the Fair Market Value of Common Stock is $2.4500 per share.",
    )
    assert pdf_data.startswith(b"%PDF-1.")
    assert len(pdf_data) > 1500
