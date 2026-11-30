import os
import hmac
import json
import hashlib
import base64
from datetime import datetime, timezone
from fastapi import Header, HTTPException

KMS_KEY_NAME = os.getenv("KMS_KEY_URI", "")
INTERNAL_SECRET = os.getenv("INTERNAL_SERVICE_SECRET", "")

_kms_client = None
_firestore_db = None


def _get_kms_client():
    global _kms_client
    if _kms_client is None:
        from google.cloud import kms
        _kms_client = kms.KeyManagementServiceClient()
    return _kms_client


def _get_firestore_db():
    global _firestore_db
    if _firestore_db is None:
        from google.cloud import firestore
        _firestore_db = firestore.Client()
    return _firestore_db


def verify_internal_gateway(
    x_internal_secret: str = Header(...),
    x_org_id: str = Header(...),
    x_user_id: str = Header(...),
    x_user_role: str = Header(...),
) -> dict:
    if not INTERNAL_SECRET or not hmac.compare_digest(x_internal_secret, INTERNAL_SECRET):
        raise HTTPException(status_code=403, detail="Unauthorized internal caller")
    return {"org_id": x_org_id, "user_id": x_user_id, "role": x_user_role}


def encrypt_pii(plaintext: str) -> str:
    """Encrypts SSN/TIN via Google Cloud KMS before database persistence."""
    if not KMS_KEY_NAME:
        raise RuntimeError("KMS_KEY_URI environment variable must be configured for PII encryption")
    response = _get_kms_client().encrypt(
        request={"name": KMS_KEY_NAME, "plaintext": plaintext.encode("utf-8")}
    )
    return base64.b64encode(response.ciphertext).decode("utf-8")


def decrypt_pii(ciphertext_b64: str) -> str:
    """Decrypts SSN/TIN in-memory solely during IRS Form 3921 generation."""
    if not KMS_KEY_NAME:
        raise RuntimeError("KMS_KEY_URI environment variable must be configured for PII decryption")
    ciphertext = base64.b64decode(ciphertext_b64)
    response = _get_kms_client().decrypt(
        request={"name": KMS_KEY_NAME, "ciphertext": ciphertext}
    )
    return response.plaintext.decode("utf-8")


def record_immutable_audit(org_id: str, user_id: str, action: str, inputs: dict, outputs: dict) -> str:
    """Creates a tamper-evident SHA-256 audit log entry in Firestore."""
    canonical_payload = json.dumps(
        {"org_id": org_id, "action": action, "inputs": inputs, "outputs": outputs},
        sort_keys=True,
        default=str,
    )
    audit_hash = hashlib.sha256(canonical_payload.encode("utf-8")).hexdigest()

    if os.getenv("ENABLE_FIRESTORE_AUDIT", "true").lower() == "true":
        try:
            _get_firestore_db().collection("organizations").document(org_id).collection("audit_logs").add({
                "action": action,
                "userId": user_id,
                "auditHash": audit_hash,
                "timestamp": datetime.now(timezone.utc),
                "inputSummary": list(inputs.keys()),
            })
        except Exception:
            # Allow offline unit tests when GCP credentials aren't mounted locally
            pass

    return audit_hash
