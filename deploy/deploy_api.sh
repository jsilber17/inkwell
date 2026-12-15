#!/usr/bin/env bash
# Build and deploy the API as Cloud Run service `inkwell-api`.
#
#   PROJECT_ID=inkwell-coach ALLOWED_EMAILS=you@gmail.com ./deploy/deploy_api.sh
#   (ALLOWED_EMAILS can be left out once the service exists; it keeps its list
#   and any other env vars set on it.)
#
# The service is public at the network level (Firebase Hosting forwards /api/**
# to it); every /api request is checked for a Firebase ID token whose email is
# in ALLOWED_EMAILS.
set -euo pipefail
# gcloud prompts are hidden behind >/dev/null here and would hang the script.
export CLOUDSDK_CORE_DISABLE_PROMPTS=1

PROJECT_ID="${PROJECT_ID:?Set PROJECT_ID}"
REGION="${REGION:-us-central1}"
REPO="${REPO:-inkwell}"
SERVICE="${SERVICE:-inkwell-api}"
TIME_ZONE="${TIME_ZONE:-America/Denver}"
# 1 keeps one server warm so the app opens without a cold start (a few dollars a month).
MIN_INSTANCES="${MIN_INSTANCES:-0}"
# ALLOWED_EMAILS is only needed the first time: later deploys keep the service's list.
EXISTS="$(gcloud run services list --region="$REGION" --project="$PROJECT_ID" --filter="metadata.name=$SERVICE" --format='value(metadata.name)')"
if [ -z "$EXISTS" ]; then
  : "${ALLOWED_EMAILS:?Set ALLOWED_EMAILS to the Google account(s) allowed to use the app}"
fi
ENV_VARS="GOOGLE_CLOUD_PROJECT=${PROJECT_ID}|TZ_NAME=${TIME_ZONE}"
if [ -n "${ALLOWED_EMAILS:-}" ]; then ENV_VARS="ALLOWED_EMAILS=${ALLOWED_EMAILS}|${ENV_VARS}"; fi
IMAGE="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO}/api:latest"
API_SA="inkwell-api@${PROJECT_ID}.iam.gserviceaccount.com"

cd "$(dirname "$0")/.."
gcloud config set project "$PROJECT_ID" >/dev/null

echo "Building $IMAGE"
gcloud builds submit --config=deploy/cloudbuild-api.yaml --substitutions="_IMAGE=${IMAGE}" .

SECRET_FLAGS=()
if gcloud secrets describe anthropic-api-key --project="$PROJECT_ID" >/dev/null 2>&1; then
  gcloud secrets add-iam-policy-binding anthropic-api-key --project="$PROJECT_ID" \
    --member="serviceAccount:$API_SA" --role=roles/secretmanager.secretAccessor >/dev/null
  SECRET_FLAGS=(--set-secrets=ANTHROPIC_API_KEY=anthropic-api-key:latest)
else
  echo "No anthropic-api-key secret: deploying without the tutor (built-in prompts only)"
fi

echo "Deploying $SERVICE"
gcloud run deploy "$SERVICE" \
  ${SECRET_FLAGS[@]+"${SECRET_FLAGS[@]}"} \
  --image="$IMAGE" \
  --region="$REGION" \
  --service-account="$API_SA" \
  --allow-unauthenticated \
  --min-instances="$MIN_INSTANCES" \
  --cpu-boost \
  --max-instances=2 \
  --memory=512Mi \
  --timeout=300 \
  --update-env-vars="^|^${ENV_VARS}"
