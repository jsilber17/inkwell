"""Firebase Auth: every /api request must carry an ID token for an allowed email.

Copied from the nutrition app, minus its agent key: nothing but your own
Google sign-in can read this app's writing.
"""

from __future__ import annotations

import os
from functools import lru_cache

from fastapi import Header, HTTPException


@lru_cache
def _firebase_app():
    import firebase_admin

    return firebase_admin.initialize_app()


def allowed_emails() -> set[str]:
    raw = os.environ.get("ALLOWED_EMAILS", "")
    return {e.strip().lower() for e in raw.split(",") if e.strip()}


def auth_disabled() -> bool:
    if os.environ.get("AUTH_DISABLED") != "1":
        return False
    if os.environ.get("K_SERVICE"):  # set on Cloud Run: never allow the bypass there
        raise RuntimeError("AUTH_DISABLED=1 is only allowed for local development")
    return True


def require_user(authorization: str | None = Header(default=None)) -> str:
    """FastAPI dependency; returns the caller's email."""
    if auth_disabled():
        return "local-dev"
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Missing bearer token")

    from firebase_admin import auth

    try:
        claims = auth.verify_id_token(authorization.removeprefix("Bearer "), app=_firebase_app())
    except Exception:
        raise HTTPException(401, "Invalid or expired token")

    email = (claims.get("email") or "").lower()
    if not claims.get("email_verified") or email not in allowed_emails():
        raise HTTPException(403, "This account isn't allowed")
    return email


# ── Read-only feed for the Silber goals dashboard ──
# The Macros app's API (Cloud Run service account below, in its own project)
# fetches daily writing totals to show on Silber's writing goal. It proves who it
# is with a Google-signed ID token minted by Cloud Run for SERVICE_AUDIENCE, so
# there's no shared secret. Only GET /api/integrations/* accepts it.

SERVICE_AUDIENCE = "inkwell-integrations"
DEFAULT_SERVICE_CALLERS = "mfp-api@mfp-pipeline.iam.gserviceaccount.com"


def allowed_service_callers() -> set[str]:
    raw = os.environ.get("ALLOWED_SERVICE_ACCOUNTS", DEFAULT_SERVICE_CALLERS)
    return {e.strip().lower() for e in raw.split(",") if e.strip()}


def verify_service_token(token: str) -> dict:
    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token

    return id_token.verify_oauth2_token(token, google_requests.Request(), audience=SERVICE_AUDIENCE)


def require_service(authorization: str | None = Header(default=None)) -> str:
    """FastAPI dependency for the integration feed; returns the calling service account."""
    if auth_disabled():
        return "local-dev"
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "Missing bearer token")
    try:
        claims = verify_service_token(authorization.removeprefix("Bearer "))
    except Exception:
        raise HTTPException(401, "Invalid or expired token")
    email = (claims.get("email") or "").lower()
    if not claims.get("email_verified") or email not in allowed_service_callers():
        raise HTTPException(403, "This caller isn't allowed")
    return email
