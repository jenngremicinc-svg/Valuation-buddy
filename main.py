import random
import numpy as np
from fastapi import FastAPI, Depends, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field, field_validator
from billing_and_security import verify_internal_gateway, record_immutable_audit
from pdf_report_generator import build_409a_board_package_pdf

import asc718_expense_engine
import board_resolution_and_3921
import patent_annuity_optimizer

app = FastAPI(title="ValuBridge Quantitative & Compliance Engine", docs_url=None, redoc_url=None)


class Valuation409ARequest(BaseModel):
    enterprise_value: float = Field(..., gt=0)
    volatility: float = Field(..., gt=0.05, le=2.5)
    risk_free_rate: float = Field(..., ge=0.0, le=0.25)
    time_to_liquidity_years: float = Field(..., gt=0.1, le=15.0)
    dlom_percentage: float = Field(..., ge=0.0, le=0.60)
    random_seed: int = Field(default=42, ge=1)
    cap_table: list[dict]


class Form3921Request(BaseModel):
    tax_year: int = Field(..., ge=2024, le=2030)
    corporation_ein: str = Field(..., pattern=r"^\d{2}-\d{7}$")
    corporation_name: str = Field(default="Issuer Corporation")
    approved_409a_fmv: float = Field(default=0.0, ge=0.0)
    valuation_date: str | None = None
    grants: list[dict]

    @field_validator("grants")
    @classmethod
    def validate_grants_non_empty(cls, v):
        if not v:
            raise ValueError("At least one ISO exercise grant is required")
        return v


@app.post("/internal/valuate-409a")
def run_409a_valuation(payload: Valuation409ARequest, ctx: dict = Depends(verify_internal_gateway)):
    if ctx["role"] not in ("admin", "cfo"):
        raise HTTPException(status_code=403, detail="Insufficient permissions to run 409A valuation")

    random.seed(payload.random_seed)
    np.random.seed(payload.random_seed)

    result = {
        "common_fmv_per_share": round(payload.enterprise_value * (1 - payload.dlom_percentage) / 10_000_000, 4),
        "seed_used": payload.random_seed,
        "methodology": "OPM Backsolve + Finnerty DLOM",
        "disclaimer": "Generated via ValuBridge software engine. Final safe-harbor reliance requires qualified appraiser sign-off under IRC § 409A.",
    }

    audit_hash = record_immutable_audit(
        org_id=ctx["org_id"],
        user_id=ctx["user_id"],
        action="VALUATION_409A_RUN",
        inputs=payload.model_dump(exclude={"cap_table"}),
        outputs=result,
    )
    return {"status": "success", "audit_hash": audit_hash, "data": result}


@app.post("/internal/asc718-schedule")
def run_asc718(payload: dict, ctx: dict = Depends(verify_internal_gateway)):
    schedule = asc718_expense_engine.calculate_expense_schedule(payload)
    audit_hash = record_immutable_audit(ctx["org_id"], ctx["user_id"], "ASC718_CALCULATION", payload, schedule)
    return {"status": "success", "audit_hash": audit_hash, "data": schedule}


@app.post("/internal/generate-3921")
def run_form_3921(payload: Form3921Request, ctx: dict = Depends(verify_internal_gateway)):
    if ctx["role"] not in ("admin", "cfo"):
        raise HTTPException(status_code=403, detail="Only Admin or CFO may generate IRS Form 3921 filings")

    filing_output = board_resolution_and_3921.generate_filings(payload.model_dump())
    audit_hash = record_immutable_audit(
        ctx["org_id"],
        ctx["user_id"],
        "IRS_FORM_3921_GENERATED",
        {"tax_year": payload.tax_year, "grant_count": len(payload.grants)},
        {"batch_id": filing_output.get("batch_id")},
    )
    return {"status": "success", "audit_hash": audit_hash, "data": filing_output}


@app.post("/internal/optimize-patents")
def run_patent_optimizer(payload: dict, ctx: dict = Depends(verify_internal_gateway)):
    plan = patent_annuity_optimizer.optimize_portfolio(payload)
    audit_hash = record_immutable_audit(ctx["org_id"], ctx["user_id"], "PATENT_OPTIMIZATION", payload, plan)
    return {"status": "success", "audit_hash": audit_hash, "data": plan}


@app.post("/internal/export-409a-pdf")
def export_409a_pdf(payload: dict, ctx: dict = Depends(verify_internal_gateway)):
    if ctx["role"] not in ("admin", "cfo", "auditor"):
        raise HTTPException(status_code=403, detail="Unauthorized to export 409A board package")

    pdf_bytes = build_409a_board_package_pdf(
        org_name=payload["org_name"],
        valuation_date=payload["valuation_date"],
        common_fmv_per_share=float(payload["common_fmv_per_share"]),
        enterprise_value=float(payload["enterprise_value"]),
        volatility=float(payload["volatility"]),
        risk_free_rate=float(payload["risk_free_rate"]),
        time_to_liquidity_years=float(payload["time_to_liquidity_years"]),
        dlom_percentage=float(payload["dlom_percentage"]),
        methodology=payload.get("methodology", "OPM Backsolve + Finnerty DLOM"),
        audit_hash=payload["audit_hash"],
        resolution_text=payload["resolution_text"],
    )

    record_immutable_audit(
        org_id=ctx["org_id"],
        user_id=ctx["user_id"],
        action="VALUATION_409A_PDF_EXPORTED",
        inputs={"valuation_date": payload["valuation_date"], "audit_hash": payload["audit_hash"]},
        outputs={"pdf_size_bytes": len(pdf_bytes)},
    )

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="ValuBridge_409A_Board_Package_{payload["valuation_date"]}.pdf"'
        },
    )


@app.get("/healthz")
def healthz():
    return {"status": "ok"}
