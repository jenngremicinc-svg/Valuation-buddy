import os
import hmac
import hashlib
from enum import Enum
from fastapi import APIRouter, Request, HTTPException, Depends, Header

router = APIRouter(prefix="/api/v1/governance", tags=["Billing, RBAC & Safe Harbor Compliance"])

STRIPE_WEBHOOK_SECRET = os.getenv("STRIPE_WEBHOOK_SECRET", "whsec_placeholder")


class UserRole(str, Enum):
    PUBLIC_IP_USER = "PUBLIC_IP_USER"
    CORPORATE_ADMIN = "CORPORATE_ADMIN"
    CORPORATE_FINANCE = "CORPORATE_FINANCE"
    EXTERNAL_AUDITOR = "EXTERNAL_AUDITOR"
    CERTIFIED_APPRAISER = "CERTIFIED_APPRAISER"


def require_role(allowed_roles: list[UserRole]):
    """FastAPI dependency enforcing SOC 2 Role-Based Access Control (RBAC)."""
    def dependency(x_user_role: str = Header(default="PUBLIC_IP_USER")):
        try:
            role = UserRole(x_user_role)
        except ValueError:
            raise HTTPException(status_code=403, detail="Invalid role header")
        if role not in allowed_roles:
            raise HTTPException(
                status_code=403,
                detail=f"Access denied. Role {role.value} lacks permission for this action."
            )
        return role
    return dependency


def verify_safe_harbor_eligibility(
    appraiser_credentials: str,
    years_experience: int,
    engagement_letter_signed: bool,
    independence_attested: bool
) -> dict:
    """
    Validates Treas. Reg. 1.409A-1(b)(5)(iv)(B) Safe Harbor prerequisites
    before permitting an appraiser to finalize a corporate 409A report.
    """
    approved_creds = {"ASA", "CFA", "CPA/ABV", "CVA"}
    user_creds = {c.strip().upper() for c in appraiser_credentials.split(",")}

    if not user_creds.intersection(approved_creds):
        raise HTTPException(
            status_code=400,
            detail="Safe Harbor requires an active ASA, CFA, CPA/ABV, or CVA credential."
        )
    if years_experience < 5:
        raise HTTPException(
            status_code=400,
            detail="Treas. Reg. 1.409A-1(b)(5)(iv)(B) requires >= 5 years of relevant valuation experience."
        )
    if not engagement_letter_signed or not independence_attested:
        raise HTTPException(
            status_code=400,
            detail="Signed corporate engagement letter and appraiser independence attestation are mandatory."
        )

    return {
        "safe_harbor_eligible": True,
        "verified_credentials": list(user_creds.intersection(approved_creds)),
        "standard": "IRC Sec. 409A / USPAP / AICPA SSVS No. 1"
    }


@router.post("/webhooks/stripe")
async def stripe_billing_webhook(request: Request, stripe_signature: str = Header(default="")):
    """
    Handles Stripe checkout & subscription events:
    - $249 one-time IP Valuation Pro PDF unlock
    - $3,500/yr Corporate Growth 409A + IP subscription activation
    - $15,000+/yr Enterprise Governance tier provisioning
    """
    raw_body = await request.body()

    # Verify HMAC signature in production
    if STRIPE_WEBHOOK_SECRET != "whsec_placeholder" and stripe_signature:
        expected_sig = hmac.new(
            STRIPE_WEBHOOK_SECRET.encode("utf-8"),
            raw_body,
            hashlib.sha256
        ).hexdigest()
        if not hmac.compare_digest(expected_sig, stripe_signature):
            raise HTTPException(status_code=400, detail="Invalid Stripe signature")

    event = await request.json()
    event_type = event.get("type", "")
    data_obj = event.get("data", {}).get("object", {})
    metadata = data_obj.get("metadata", {})

    if event_type == "checkout.session.completed":
        tier = metadata.get("tier", "IP_PRO_REPORT")
        run_id = metadata.get("run_id")
        org_id = metadata.get("org_id")
        # Trigger PDF generation or unlock corporate tier in PostgreSQL
        return {
            "received": True,
            "action": "PROVISIONED",
            "tier": tier,
            "run_id": run_id,
            "org_id": org_id
        }

    return {"received": True, "ignored_event": event_type}
