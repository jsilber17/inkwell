# Inkwell

A fiction writing coach for one writer: a daily 20-minute session built from what
the research says improves writing (one craft skill at a time, a constraint, a
criterion, revision, and feedback you ask for), a paper-book reading log, and the
77-day challenge as one tab.

Spec: "Fiction writing coach app: v1 spec" (Claude Doc).

## What's in v1

- **Today**: goal rings (write 20 min, read 10 pages), today's prompt and exercise,
  the book you're reading with a "I'm on page ___" number pad, free write, and
  paper minutes.
- **Editor**: full-screen serif editor, 20:00 countdown from timestamps (keeps
  time if the phone locks), chime at zero then counts up, autosave to the phone
  (IndexedDB) every 2 s and to the server every 10 s.
- **Tutor**: Critique or Edit, Gentle, Workshop or Brutal, on the whole piece or a
  selected passage (up to 3,000 words). Critique quotes your text and never
  rewrites; quotes that aren't really in the piece are dropped. Edit shows a
  word-level tracked-changes diff and saves as a new version, never overwriting.
- **Craft record**: ten skills, each Unknown, Weak, Developing or Secure from the
  tutor's ratings. Self-ratings are kept beside them, and Progress shows how
  often you and the tutor agree.
- **Planner (plain Python)**: scores skills (Weak +3, Unknown +2, Developing +1,
  plus days since practiced, capped at 5), never repeats yesterday's skills, and
  gives the prompt and the exercise different skills. Sunday is a free write.
- **Exercise library**: 20 hand-written exercises, two per skill, across seven
  types (imitate, constrain, compress, expand, revise, POV shift, dread), in
  `api/craft.py`.
- **Write, Library, Progress, Challenge, Settings** tabs, export (JSON plus
  Markdown in a zip) and delete-everything.

Cut from v1 as planned: push reminders, weekly note, exercise variants, separate
book quotes (a note field instead), tutor follow-up replies, projects.

## AI

Claude Opus 5.5 (`claude-opus-5-5`), structured outputs, server-side refusal
fallbacks, cached system prompts. Effort is low for prompts and medium for the
tutor. Calls run only when you open the day (one prompt) or press Send. Limits:
30 tutor calls and 3 new prompts a day, and a monthly spend cap (default $10)
shown in Settings. Without an Anthropic key the app still works, with built-in
prompts and no tutor.

## Privacy

Only your Google account (ALLOWED_EMAILS) can call the API. Browsers can't read
Firestore (rules deny all). The app has its own Google Cloud project, with no
agent key. Piece bodies and tutor replies are never logged. No analytics or
third-party scripts; system fonts only.

## Run locally

```sh
python -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
AUTH_DISABLED=1 STORE=memory CORS_ORIGINS=http://localhost:3000 .venv/bin/uvicorn api.main:app --reload --port 8765
cd web && npm ci
printf 'NEXT_PUBLIC_API_BASE=http://localhost:8765\nNEXT_PUBLIC_AUTH_DISABLED=1\n' > .env.local && npm run dev
```

Tests: `pytest` and `cd web && npm run typecheck && npm run build`.

## Put it online (one time, in Cloud Shell)

1. `PROJECT_ID=inkwell-coach ./deploy/setup_gcp.sh` (creates the project; link
   billing when it asks, then run it again). Add the Anthropic key as the secret
   it describes.
2. `PROJECT_ID=inkwell-coach ALLOWED_EMAILS=you@gmail.com ./deploy/launch_app.sh`,
   then the two browser clicks it prints.
3. `PROJECT_ID=inkwell-coach ./deploy/setup_github_deploy.sh`, then add the two
   repository variables it prints. From then on, every merge to `master` deploys.

On iPhone: open the site in Safari, Share, Add to Home Screen.
