# Claude Code notes

- Backend: FastAPI in `api/` (`main.py` endpoints, `craft.py` skills/exercises/planner, `ai.py` Claude calls, `store.py` Firestore or in-memory). Tests in `tests/` use `MemoryStore` and never call Claude.
- Frontend: Next.js static export in `web/` (App Router, Tailwind, SWR). Pages that read query params (`/edit`, `/piece`) wrap in `Suspense`.
- Firestore queries use at most one range field and no `order_by` on another field, so no composite indexes are needed; sort in Python.
- Never log piece bodies or tutor output. Keep Claude calls on explicit user action only.
- Before pushing: `pytest -q` and `cd web && npm run typecheck && npm run build`. Merging to `master` deploys once the repo variables `GCP_PROJECT_ID` and `GCP_WIF_PROVIDER` exist.
