"""
Board of Directors 409A Adoption Resolution & IRS Form 3921 ISO Exercise Generator
Produces print-ready HTML/PDF governance resolutions and IRS Section 6039 Form 3921 filings.
"""
from dataclasses import dataclass
from datetime import date
from typing import List, Dict
from weasyprint import HTML


@dataclass
class BoardResolutionInput:
    company_name: str
    state_of_incorporation: str
    board_meeting_date: date
    valuation_date: date
    appraiser_firm: str
    common_fmv_per_share: float
    director_names: List[str]
    option_plan_name: str = "2026 Equity Incentive Plan"


@dataclass
class Form3921ExerciseInput:
    corporation_name: str
    corporation_address: str
    corporation_ein: str
    employee_name: str
    employee_address: str
    employee_ssn_last4: str
    tax_year: int
    box1_grant_date: date
    box2_exercise_date: date
    box3_exercise_price_per_share: float
    box4_fmv_per_share_on_exercise: float   # From active 409A report
    box5_shares_transferred: int


def generate_board_resolution_pdf(data: BoardResolutionInput, output_path: str) -> str:
    """Generates a formal Unanimous Written Consent of the Board adopting a 409A FMV."""
    directors_html = "".join(
        f"<div style='margin-top: 28px; width: 45%; display: inline-block;'>"
        f"<div style='border-bottom: 1px solid #1e293b; height: 24px;'></div>"
        f"<p style='margin: 4px 0 0 0; font-size: 10pt;'><strong>{name}</strong>, Director</p></div>"
        for name in data.director_names
    )

    html = f"""
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset="utf-8"/>
        <style>
            @page {{ size: letter; margin: 1in; }}
            body {{ font-family: Georgia, serif; color: #0f172a; line-height: 1.55; font-size: 11pt; }}
            h1 {{ text-align: center; font-size: 14pt; text-transform: uppercase; letter-spacing: 0.04em; }}
            h2 {{ text-align: center; font-size: 11pt; font-weight: normal; margin-bottom: 24px; }}
            .recital {{ margin-bottom: 14px; text-align: justify; }}
            .resolved {{ margin-left: 18px; margin-bottom: 14px; text-align: justify; }}
        </style>
    </head>
    <body>
        <h1>Action by Unanimous Written Consent of the Board of Directors of {data.company_name}</h1>
        <h2>Effective as of {data.board_meeting_date.strftime("%B %d, %Y")}</h2>

        <p class="recital">
            The undersigned, constituting all of the members of the Board of Directors (the "<strong>Board</strong>")
            of <strong>{data.company_name}</strong>, a {data.state_of_incorporation} corporation (the "<strong>Company</strong>"),
            acting pursuant to the General Corporation Law of {data.state_of_incorporation} and the Bylaws of the Company,
            hereby adopt the following resolutions by unanimous written consent:
        </p>

        <p class="recital">
            <strong>WHEREAS</strong>, the Company maintains the {data.option_plan_name} (the "<strong>Plan</strong>")
            under which the Board may grant incentive and nonqualified stock options to purchase shares of the Company's Common Stock;
        </p>

        <p class="recital">
            <strong>WHEREAS</strong>, the Board has engaged <strong>{data.appraiser_firm}</strong>, an independent, qualified
            third-party valuation firm, to perform an appraisal of the fair market value of the Company's Common Stock as of
            <strong>{data.valuation_date.strftime("%B %d, %Y")}</strong> in accordance with Internal Revenue Code Section 409A
            and Treasury Regulation § 1.409A-1(b)(5)(iv)(B) (the "<strong>409A Valuation Report</strong>"); and
        </p>

        <p class="recital">
            <strong>WHEREAS</strong>, the Board has reviewed the 409A Valuation Report and all material facts relating to the
            financial condition, capital structure, and business prospects of the Company since the valuation date.
        </p>

        <p class="resolved">
            <strong>NOW, THEREFORE, BE IT RESOLVED</strong>, that the Board hereby accepts and adopts the 409A Valuation Report
            and determines that the fair market value of one share of the Company's Common Stock as of
            {data.board_meeting_date.strftime("%B %d, %Y")} is <strong>${data.common_fmv_per_share:,.2f} per share</strong>;
        </p>

        <p class="resolved">
            <strong>RESOLVED FURTHER</strong>, that any stock options granted under the Plan on or after the date hereof
            shall have an exercise price per share equal to or greater than <strong>${data.common_fmv_per_share:,.2f}</strong>
            until the earlier of twelve (12) months from {data.valuation_date.strftime("%B %d, %Y")} or the occurrence of
            a material event affecting the valuation of the Company's Common Stock; and
        </p>

        <p class="resolved">
            <strong>RESOLVED FURTHER</strong>, that the officers of the Company are hereby authorized and directed to
            execute all option agreements, regulatory filings, and corporate records necessary to carry out the foregoing resolutions.
        </p>

        <div style="margin-top: 36px;">
            {directors_html}
        </div>
    </body>
    </html>
    """
    HTML(string=html).write_pdf(output_path)
    return output_path


def generate_form_3921_summary(data: Form3921ExerciseInput) -> Dict:
    """
    Computes IRS Form 3921 (Copy B Employee Statement & Copy A IRS Filing) fields
    and Alternative Minimum Tax (AMT) preference spread under IRC Section 6039.
    """
    # IRS Form 3921 Boxes 3 & 4 are reported to 2 decimal places
    ex_price = round(data.box3_exercise_price_per_share, 2)
    fmv_exercise = round(data.box4_fmv_per_share_on_exercise, 2)
    total_exercise_cost = round(ex_price * data.box5_shares_transferred, 2)
    total_fmv_at_exercise = round(fmv_exercise * data.box5_shares_transferred, 2)
    amt_bargain_element = round(max(0.0, total_fmv_at_exercise - total_exercise_cost), 2)

    return {
        "form": "IRS Form 3921 (Rev. April 2025 / Continuous Use)",
        "tax_year": data.tax_year,
        "transferor": {
            "name": data.corporation_name,
            "address": data.corporation_address,
            "ein": data.corporation_ein,
        },
        "employee": {
            "name": data.employee_name,
            "address": data.employee_address,
            "tin_masked": f"***-**-{data.employee_ssn_last4}",
        },
        "boxes": {
            "box_1_date_option_granted": data.box1_grant_date.isoformat(),
            "box_2_date_option_exercised": data.box2_exercise_date.isoformat(),
            "box_3_exercise_price_per_share": f"{ex_price:.2f}",
            "box_4_fmv_per_share_on_exercise_date": f"{fmv_exercise:.2f}",
            "box_5_number_of_shares_transferred": data.box5_shares_transferred,
        },
        "tax_analytics": {
            "total_cash_paid": total_exercise_cost,
            "total_fmv_transferred": total_fmv_at_exercise,
            "amt_preference_spread_irc_56": amt_bargain_element,
            "deadlines": {
                "employee_copy_b_due": f"{data.tax_year + 1}-01-31",
                "irs_paper_copy_a_due": f"{data.tax_year + 1}-02-28",
                "irs_electronic_fire_due": f"{data.tax_year + 1}-03-31",
            },
        },
    }
