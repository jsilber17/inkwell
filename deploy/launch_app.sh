#!/usr/bin/env bash
# Put the app online the first time: Firebase setup, API, and the web app.
# Safe to re-run; steps that are already done are skipped. Run setup_gcp.sh first.
#
#   PROJECT_ID=inkwell-coach ALLOWED_EMAILS=you@gmail.com ./deploy/launch_app.sh
set -euo pipefail
# gcloud prompts are hidden behind >/dev/null here and would hang the script.
export CLOUDSDK_CORE_DISABLE_PROMPTS=1

PROJECT_ID="${PROJECT_ID:-inkwell-coach}"
: "${ALLOWED_EMAILS:?Set ALLOWED_EMAILS to the Google account(s) allowed to use the app}"
case "$ALLOWED_EMAILS" in *you@gmail.com*) echo "Replace you@gmail.com with your real address"; exit 1;; esac
cd "$(dirname "$0")/.."

if command -v firebase >/dev/null; then fb() { firebase "$@"; }; else fb() { npx -y firebase-tools@15.34.1 "$@"; }; fi
json() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=JSON.parse(s).result;console.log(eval(process.argv[1])??"")})' "$1"; }

echo "== Firebase login"
fb login

echo "== Adding Firebase to $PROJECT_ID"
if ! fb projects:list --json | json 'r.map(p=>p.projectId).join(" ")' | grep -qw "$PROJECT_ID"; then
  fb projects:addfirebase "$PROJECT_ID" || {
    echo "Couldn't add Firebase from here. Add it in the browser instead:"
    echo "  https://console.firebase.google.com -> Create a project -> pick $PROJECT_ID (Analytics off), then re-run."
    exit 1
  }
fi
if ! fb hosting:sites:list --project="$PROJECT_ID" --json | json '(r.sites ?? r).map(s=>s.name).join(" ")' | grep -q "sites/$PROJECT_ID"; then
  fb hosting:sites:create "$PROJECT_ID" --project="$PROJECT_ID" || true
fi

echo "== Web app config"
APP_ID="$(fb apps:list WEB --project="$PROJECT_ID" --json | json 'r[0]?.appId')"
if [ -z "$APP_ID" ]; then
  fb apps:create WEB inkwell-web --project="$PROJECT_ID" --json >/dev/null
fi

echo "== API"
PROJECT_ID="$PROJECT_ID" ALLOWED_EMAILS="$ALLOWED_EMAILS" ./deploy/deploy_api.sh

echo "== Web app"
PROJECT_ID="$PROJECT_ID" ./deploy/deploy_web.sh

cat <<MSG

Deployed: https://$PROJECT_ID.web.app

Two one-time clicks in the browser before signing in:
 1. Turn on Google sign-in (Google -> Enable -> pick your email -> Save):
    https://console.firebase.google.com/project/$PROJECT_ID/authentication/providers
 2. Open "Web client (auto created by Google Service)", add this under
    Authorized redirect URIs, Save:
      https://$PROJECT_ID.web.app/__/auth/handler
    https://console.cloud.google.com/apis/credentials?project=$PROJECT_ID

Then open the link in Safari on your iPhone, Share -> Add to Home Screen.
For deploy-on-merge: ./deploy/setup_github_deploy.sh
MSG
