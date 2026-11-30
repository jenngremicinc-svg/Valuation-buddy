import uuid
from datetime import date, datetime, timezone
from pydantic import BaseModel, Field, field_validator
from billing_and_security import encrypt_pii


class ISOExerciseRecord(BaseModel):
    employee_name: str = Field(..., min_length=2)
    employee_ssn: str = Field(..., pattern=r"^\d{3}-\d{2}-\d{4}$")
    employee_address: str = Field(..., min_length=5)
    grant_date: date
    exercise_date: date
    exercise_price_per_share: float = Field(..., gt=0)
    fmv_per_share_at_exercise: float = Field(..., gt=0)
    shares_transferred: int = Field(..., gt=0)

    @field_validator("exercise_date")
    @classmethod
    def exercise_after_grant(cls, v: date, info):
        if "grant_date" in info.data and v < info.data["grant_date"]:
            raise ValueError("Exercise date cannot precede grant date")
        return v


def generate_filings(payload: dict) -> dict:
    tax_year = payload["tax_year"]
    corp_ein = payload["corporation_ein"]
    corp_name = payload.get("corporation_name", "Issuer Corporation")
    batch_id = f"3921-{tax_year}-{uuid.uuid4().hex[:8].upper()}"

    processed_forms = []
    for raw_grant in payload["grants"]:
        rec = ISOExerciseRecord(**raw_grant)
        if rec.exercise_date.year != tax_year:
            raise ValueError(f"Exercise date {rec.exercise_date} does not match tax year {tax_year}")

        spread_total = round((rec.fmv_per_share_at_exercise - rec.exercise_price_per_share) * rec.shares_transferred, 2)
        encrypted_ssn = encrypt_pii(rec.employee_ssn)
        masked_ssn = f"***-**-{rec.employee_ssn[-4:]}"

        processed_forms.append({
            "form_id": f"F3921-{uuid.uuid4().hex[:10].upper()}",
            "tax_year": tax_year,
            "payer_ein": corp_ein,
            "recipient_name": rec.employee_name,
            "recipient_ssn_masked": masked_ssn,
            "recipient_ssn_kms_cipher": encrypted_ssn,
            "box_1_date_option_granted": rec.grant_date.isoformat(),
            "box_2_date_option_exercised": rec.exercise_date.isoformat(),
            "box_3_exercise_price_per_share": round(rec.exercise_price_per_share, 4),
            "box_4_fmv_per_share_on_exercise": round(rec.fmv_per_share_at_exercise, 4),
            "box_5_shares_transferred": rec.shares_transferred,
            "amt_preference_spread_usd": max(spread_total, 0.0),
            "deadlines": {
                "copy_b_employee_due": f"{tax_year + 1}-01-31",
                "copy_a_irs_fire_due": f"{tax_year + 1}-03-31",
            },
        })

    fmv_409a = payload.get("approved_409a_fmv", 0.0)
    valuation_date = payload.get("valuation_date", date.today().isoformat())
    resolution_text = (
        f"UNANIMOUS WRITTEN CONSENT OF THE BOARD OF DIRECTORS OF {corp_name.upper()}\n"
        f"Determination of Fair Market Value (IRC Section 409A)\n\n"
        f"RESOLVED, that after reviewing the independent valuation report dated {valuation_date}, "
        f"the Board hereby determines that the Fair Market Value of the Company's Common Stock is "
        f"${fmv_409a:.4f} per share for purposes of Section 409A of the Internal Revenue Code of 1986, as amended."
    )

    return {
        "batch_id": batch_id,
        "generated_at_utc": datetime.now(timezone.utc).isoformat(),
        "form_count": len(processed_forms),
        "forms": processed_forms,
        "board_resolution_draft": resolution_text,
    }
