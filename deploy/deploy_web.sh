#!/usr/bin/env bash
# Build the web app and deploy it (plus Firestore rules) to Firebase Hosting.
# Writes web/.env.local from the project's Firebase web app config.
#
#   PROJECT_ID=inkwell-coach ./deploy/deploy_web.sh
set -euo pipefail

PROJECT_ID="${PROJECT_ID:?Set PROJECT_ID}"
cd "$(dirname "$0")/.."

fb() { npx -y firebase-tools@15.34.1 "$@"; }
json() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=JSON.parse(s).result;console.log(eval(process.argv[1])??"")})' "$1"; }

APP_ID="$(fb apps:list WEB --project="$PROJECT_ID" --json | json 'r[0]?.appId')"
: "${APP_ID:?No Firebase web app in $PROJECT_ID (run deploy/launch_app.sh once first)}"
API_KEY="$(fb apps:sdkconfig WEB "$APP_ID" --project="$PROJECT_ID" --json \
  | json 'r.sdkConfig?.apiKey ?? r.fileContents.match(/"apiKey":\s*"([^"]+)"/)[1]')"
cat > web/.env.local <<ENV
NEXT_PUBLIC_FIREBASE_API_KEY=$API_KEY
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=$PROJECT_ID.web.app
NEXT_PUBLIC_FIREBASE_PROJECT_ID=$PROJECT_ID
NEXT_PUBLIC_FIREBASE_APP_ID=$APP_ID
ENV

(cd web && npm ci && npm run build)
fb deploy --only hosting,firestore:rules --project="$PROJECT_ID" --non-interactive
