#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# ValuBridge 409A — Production Infrastructure Bootstrap
# ==============================================================================
PROJECT_ID="${GCP_PROJECT_ID:?Set GCP_PROJECT_ID before running}"
REGION="${GCP_REGION:-us-west1}"
KEYRING_NAME="valubridge-keyring"
KEY_NAME="pii-ssn-encryption-key"
SA_NAME="valubridge-runner"
SA_EMAIL="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"

echo "1/6 Enabling Google Cloud APIs..."
gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  cloudkms.googleapis.com \
  secretmanager.googleapis.com \
  firestore.googleapis.com \
  --project="$PROJECT_ID"

echo "2/6 Provisioning Dedicated Least-Privilege Service Account..."
if ! gcloud iam service-accounts describe "$SA_EMAIL" --project="$PROJECT_ID" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$SA_NAME" \
    --display-name="ValuBridge Production Runtime" \
    --project="$PROJECT_ID"
fi

gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/datastore.user" >/dev/null

gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/secretmanager.secretAccessor" >/dev/null

echo "3/6 Creating Google Cloud KMS Keyring & Key for IRS Form 3921 PII..."
if ! gcloud kms keyrings describe "$KEYRING_NAME" --location="$REGION" --project="$PROJECT_ID" >/dev/null 2>&1; then
  gcloud kms keyrings create "$KEYRING_NAME" --location="$REGION" --project="$PROJECT_ID"
fi

if ! gcloud kms keys describe "$KEY_NAME" --keyring="$KEYRING_NAME" --location="$REGION" --project="$PROJECT_ID" >/dev/null 2>&1; then
  gcloud kms keys create "$KEY_NAME" \
    --keyring="$KEYRING_NAME" \
    --location="$REGION" \
    --purpose="encryption" \
    --rotation-period="90d" \
    --next-rotation-time="$(date -u -d '+90 days' +%Y-%m-%dT%H:%M:%SZ)" \
    --project="$PROJECT_ID"
fi

KMS_KEY_URI="projects/${PROJECT_ID}/locations/${REGION}/keyRings/${KEYRING_NAME}/cryptoKeys/${KEY_NAME}"

gcloud kms keys add-iam-policy-binding "$KEY_NAME" \
  --keyring="$KEYRING_NAME" \
  --location="$REGION" \
  --member="serviceAccount:${SA_EMAIL}" \
  --role="roles/cloudkms.cryptoKeyEncrypterDecrypter" \
  --project="$PROJECT_ID" >/dev/null

echo "4/6 Creating Secret Manager Entries..."
create_secret_if_missing() {
  local name=$1
  local value=$2
  if ! gcloud secrets describe "$name" --project="$PROJECT_ID" >/dev/null 2>&1; then
    printf "%s" "$value" | gcloud secrets create "$name" --data-file=- --project="$PROJECT_ID"
  fi
}

INTERNAL_SECRET=$(openssl rand -hex 32)
create_secret_if_missing "INTERNAL_SERVICE_SECRET" "$INTERNAL_SECRET"
create_secret_if_missing "KMS_KEY_URI" "$KMS_KEY_URI"
create_secret_if_missing "STRIPE_SECRET_KEY" "${STRIPE_SECRET_KEY:-}"
create_secret_if_missing "STRIPE_WEBHOOK_SECRET" "${STRIPE_WEBHOOK_SECRET:-}"

echo "5/6 Building & Deploying Internal Python Quantitative Engine..."
gcloud builds submit --tag "gcr.io/${PROJECT_ID}/valubridge-engine:latest" -f Dockerfile.python . --project="$PROJECT_ID"

gcloud run deploy valubridge-engine \
  --image "gcr.io/${PROJECT_ID}/valubridge-engine:latest" \
  --region "$REGION" \
  --service-account "$SA_EMAIL" \
  --ingress internal \
  --no-allow-unauthenticated \
  --memory 1Gi \
  --cpu 2 \
  --set-secrets="INTERNAL_SERVICE_SECRET=INTERNAL_SERVICE_SECRET:latest,KMS_KEY_URI=KMS_KEY_URI:latest" \
  --project="$PROJECT_ID"

PYTHON_URL=$(gcloud run services describe valubridge-engine --region="$REGION" --project="$PROJECT_ID" --format='value(status.url)')

echo "6/6 Building & Deploying Node API Gateway (BFF)..."
gcloud builds submit --tag "gcr.io/${PROJECT_ID}/valubridge-bff:latest" -f Dockerfile.node . --project="$PROJECT_ID"

gcloud run deploy valubridge-bff \
  --image "gcr.io/${PROJECT_ID}/valubridge-bff:latest" \
  --region "$REGION" \
  --service-account "$SA_EMAIL" \
  --allow-unauthenticated \
  --memory 512Mi \
  --set-env-vars="PYTHON_ENGINE_URL=${PYTHON_URL}" \
  --set-secrets="STRIPE_SECRET_KEY=STRIPE_SECRET_KEY:latest,STRIPE_WEBHOOK_SECRET=STRIPE_WEBHOOK_SECRET:latest,INTERNAL_SERVICE_SECRET=INTERNAL_SERVICE_SECRET:latest" \
  --project="$PROJECT_ID"

BFF_URL=$(gcloud run services describe valubridge-bff --region="$REGION" --project="$PROJECT_ID" --format='value(status.url)')

echo "=============================================================================="
echo "Deployment Complete!"
echo "BFF Public URL:      ${BFF_URL}"
echo "Stripe Webhook URL:  ${BFF_URL}/api/webhooks/stripe"
echo "=============================================================================="
