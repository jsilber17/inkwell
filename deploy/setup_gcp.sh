#!/usr/bin/env bash
# One-time Google Cloud setup for Inkwell, in its own project (separate from the
# nutrition app, so nothing there can ever read your writing). Safe to re-run.
# Run in Cloud Shell from the repo root:
#
#   PROJECT_ID=inkwell-coach ./deploy/setup_gcp.sh
#
# Project IDs are global: if inkwell-coach is taken, pick another and use it
# everywhere below. The first run creates the project and stops so you can link
# billing (usage stays tiny, but Cloud Run needs billing on):
#   gcloud billing projects link "$PROJECT_ID" --billing-account=XXXXXX-XXXXXX-XXXXXX
set -euo pipefail
# gcloud prompts are hidden behind >/dev/null here and would hang the script.
export CLOUDSDK_CORE_DISABLE_PROMPTS=1

PROJECT_ID="${PROJECT_ID:-inkwell-coach}"
REGION="${REGION:-us-central1}"
REPO="${REPO:-inkwell}"
API_SA="inkwell-api@${PROJECT_ID}.iam.gserviceaccount.com"

if ! gcloud projects describe "$PROJECT_ID" >/dev/null 2>&1; then
  echo "Creating project $PROJECT_ID"
  gcloud projects create "$PROJECT_ID" --name="Inkwell"
  echo "Link billing now, then re-run this script:"
  echo "  gcloud billing projects link $PROJECT_ID --billing-account=<ID>"
  exit 0
fi

gcloud config set project "$PROJECT_ID" >/dev/null

echo "Enabling APIs"
gcloud services enable \
  run.googleapis.com \
  firestore.googleapis.com \
  secretmanager.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  firebase.googleapis.com \
  firebasehosting.googleapis.com \
  identitytoolkit.googleapis.com

if ! gcloud firestore databases describe --database='(default)' >/dev/null 2>&1; then
  echo "Creating Firestore database"
  gcloud firestore databases create --location="$REGION" --type=firestore-native
fi

if [ -z "$(gcloud firestore backups schedules list --database='(default)' --format='value(name)' 2>/dev/null)" ]; then
  echo "Scheduling daily Firestore backups (kept 30 days)"
  gcloud firestore backups schedules create --database='(default)' --recurrence=daily --retention=30d
fi

if ! gcloud artifacts repositories describe "$REPO" --location="$REGION" >/dev/null 2>&1; then
  echo "Creating Artifact Registry repo $REPO"
  gcloud artifacts repositories create "$REPO" --repository-format=docker --location="$REGION"
fi

if ! gcloud iam service-accounts describe "$API_SA" >/dev/null 2>&1; then
  echo "Creating service account inkwell-api"
  gcloud iam service-accounts create inkwell-api --display-name="Inkwell API"
fi
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:$API_SA" --role=roles/datastore.user --condition=None >/dev/null

if ! gcloud secrets describe anthropic-api-key >/dev/null 2>&1; then
  cat <<MSG

No "anthropic-api-key" secret yet. Without it the app works, with built-in prompts
and no tutor. To add it (paste the key, then Ctrl-D):
  gcloud secrets create anthropic-api-key --replication-policy=automatic --data-file=-
MSG
fi

echo "Done. Next: ALLOWED_EMAILS=you@gmail.com PROJECT_ID=$PROJECT_ID ./deploy/launch_app.sh"
