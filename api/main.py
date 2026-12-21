"""Inkwell API (FastAPI on Cloud Run, served under /api via Firebase Hosting).

Local dev with an in-memory store and auth off:
    AUTH_DISABLED=1 STORE=memory CORS_ORIGINS=http://localhost:3000 uvicorn api.main:app --reload --port 8765
"""

from __future__ import annotations

import datetime
import difflib
import io
import json
import logging
import os
import re
import zipfile
from functools import lru_cache
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field

from . import ai, craft
from .auth import require_service, require_user
from .store import FirestoreStore, MemoryStore, Store, new_id

log = logging.getLogger("inkwell")
TZ = ZoneInfo(os.environ.get("TZ_NAME", "America/Denver"))

DEFAULT_SETTINGS = {
    "write_minutes": 20,
    "pages": 10,
    "rest_day": 6,  # Monday=0 ... Sunday=6; doesn't break streaks
    "writing_time": "20:00",
    "challenge_start": "2026-12-07",
    "challenge_days": 77,
    "spend_cap_usd": 10.0,
    "tutor_mode": "critique",
    "tutor_tone": "workshop",
}
TUTOR_CALLS_PER_DAY = 30
PROMPT_REGENERATIONS_PER_DAY = 3
MAX_SESSION_MINUTES = 240
PAGE_SIZE = 30
KINDS = ("journal", "prompt", "free", "exercise", "project")

app = FastAPI(title="Inkwell API")

if os.environ.get("CORS_ORIGINS"):
    from fastapi.middleware.cors import CORSMiddleware

    app.add_middleware(CORSMiddleware, allow_origins=os.environ["CORS_ORIGINS"].split(","),
                       allow_methods=["*"], allow_headers=["*"], expose_headers=["Content-Disposition"])


@lru_cache
def _store() -> Store:
    return MemoryStore() if os.environ.get("STORE") == "memory" else FirestoreStore()


def get_store() -> Store:
    return _store()


User = Annotated[str, Depends(require_user)]
StoreDep = Annotated[Store, Depends(get_store)]


def now() -> datetime.datetime:
    return datetime.datetime.now(TZ)


def today() -> str:
    return now().date().isoformat()


def utc_now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def parse_date(value: str) -> str:
    try:
        return datetime.date.fromisoformat(value).isoformat()
    except ValueError:
        raise HTTPException(422, f"Invalid date: {value!r} (expected YYYY-MM-DD)")


def shift(date: str, days: int) -> str:
    return (datetime.date.fromisoformat(date) + datetime.timedelta(days=days)).isoformat()


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ---------- settings and usage ----------

def get_settings(store: Store) -> dict:
    doc = store.get("meta", "settings") or {}
    doc.pop("id", None)
    return {**DEFAULT_SETTINGS, **doc}


def month_usage(store: Store, month: str | None = None) -> dict:
    month = month or today()[:7]
    doc = store.get("usage", month) or {}
    return {"month": month, "cost_usd": round(doc.get("cost_usd", 0.0), 4), "calls": doc.get("calls", 0)}


def record_usage(store: Store, meta: dict) -> None:
    u = month_usage(store)
    store.set("usage", u["month"], {"cost_usd": u["cost_usd"] + meta.get("cost_usd", 0.0), "calls": u["calls"] + 1})


def check_spend(store: Store) -> None:
    if month_usage(store)["cost_usd"] >= get_settings(store)["spend_cap_usd"]:
        raise HTTPException(429, "This month's AI spend cap is reached. AI buttons are paused until the 1st.")


# ---------- days (derived totals) ----------

def recompute_day(store: Store, date: str) -> dict:
    s = get_settings(store)
    sessions = store.list("sessions", where=[("date", "==", date)])
    logs = store.list("reading_logs", where=[("date", "==", date)])
    minutes = round(sum(x.get("minutes") or 0 for x in sessions), 1)
    words = sum(max(0, x.get("words_added") or 0) for x in sessions)
    pages = sum(max(0, x.get("pages") or 0) for x in logs)
    fields = {
        "date": date, "write_minutes": minutes, "words": words, "pages": pages,
        "write_done": minutes >= s["write_minutes"], "read_done": pages >= s["pages"],
    }
    store.set("days", date, fields, merge=True)
    return get_day(store, date)


def get_day(store: Store, date: str) -> dict:
    doc = store.get("days", date) or {}
    return {
        "date": date,
        "write_minutes": doc.get("write_minutes", 0),
        "words": doc.get("words", 0),
        "pages": doc.get("pages", 0),
        "write_done": doc.get("write_done", False),
        "read_done": doc.get("read_done", False),
        "challenge": doc.get("challenge") or {"read": None, "write": None},
    }


def list_days(store: Store, start: str, end: str) -> dict[str, dict]:
    docs = store.list("days", where=[("date", ">=", start), ("date", "<=", end)])
    return {d["date"]: _day_view(d) for d in docs}


def _day_view(doc: dict) -> dict:
    return {
        "date": doc["date"], "write_minutes": doc.get("write_minutes", 0), "words": doc.get("words", 0),
        "pages": doc.get("pages", 0), "write_done": doc.get("write_done", False),
        "read_done": doc.get("read_done", False),
        "challenge": doc.get("challenge") or {"read": None, "write": None},
    }


def streak(days: dict[str, dict], key: str, end: str, rest_day: int) -> tuple[int, int]:
    """(current, best) streak of `key` done. The rest day never breaks a streak,
    and today doesn't break it until it's over."""
    if not days:
        return 0, 0
    start = min(days)
    best = run = 0
    d = start
    while d <= end:
        done = days.get(d, {}).get(key, False)
        rest = datetime.date.fromisoformat(d).weekday() == rest_day
        if done:
            run += 1
        elif not rest and d != end:
            run = 0
        best = max(best, run)
        d = shift(d, 1)
    return run, best


# ---------- pieces ----------

def piece_view(p: dict, full: bool = True) -> dict:
    out = {k: p.get(k) for k in ("id", "title", "kind", "words", "skill", "prompt_id", "exercise_id",
                                 "created_at", "updated_at", "date", "self_rating", "version_count")}
    out["skill_label"] = craft.SKILL_LABELS.get(p.get("skill") or "")
    if full:
        out["body"] = p.get("body", "")
    else:
        out["excerpt"] = re.sub(r"\s+", " ", p.get("body", ""))[:220]
    return out


def load_piece(store: Store, piece_id: str) -> dict:
    p = store.get("pieces", piece_id)
    if not p:
        raise HTTPException(404, "Piece not found")
    return p


def piece_task(store: Store, p: dict) -> dict | None:
    """The exercise or prompt the piece answers, with its criterion."""
    if p.get("exercise_id") and p["exercise_id"] in craft.EXERCISES_BY_ID:
        e = craft.EXERCISES_BY_ID[p["exercise_id"]]
        return {"type": "exercise", "title": e["title"], "instructions": e["instructions"],
                "constraint": e["constraint"], "criterion": e["criterion"], "exercise_type": e["type"]}
    if p.get("prompt_id"):
        pr = store.get("prompts", p["prompt_id"])
        if pr:
            return {"type": "prompt", "text": pr.get("text"), "constraint": pr.get("constraint"),
                    "criterion": pr.get("criterion")}
    return None


class PieceCreate(Body):
    title: str | None = Field(default=None, max_length=200)
    kind: Literal["journal", "prompt", "free", "exercise", "project"] = "free"
    body: str = Field(default="", max_length=900_000)
    prompt_id: str | None = None
    exercise_id: str | None = None


class PieceUpdate(Body):
    title: str | None = Field(default=None, max_length=200)
    kind: Literal["journal", "prompt", "free", "exercise", "project"] | None = None
    body: str | None = Field(default=None, max_length=900_000)


def _pretty_date(date: str) -> str:
    d = datetime.date.fromisoformat(date)
    return f"{d.strftime('%b')} {d.day}"


# ---------- endpoints: health ----------

@app.get("/healthz")
def healthz():
    return {"ok": True}


@app.get("/api/status")
def status(_: User):
    return {"ok": True, "ai_available": ai.ai_available(), "model": ai.MODEL, "today": today()}


# ---------- endpoints: pieces ----------

@app.get("/api/pieces")
def list_pieces(_: User, store: StoreDep, kind: str | None = None, skill: str | None = None,
                q: str | None = None, before: str | None = None):
    pieces = store.list("pieces")
    if kind:
        pieces = [p for p in pieces if p.get("kind") == kind]
    if skill:
        pieces = [p for p in pieces if p.get("skill") == skill]
    if q:
        terms = q.lower().split()
        pieces = [p for p in pieces if all(t in (p.get("title", "") + "\n" + p.get("body", "")).lower() for t in terms)]
    pieces.sort(key=lambda p: p.get("updated_at") or "", reverse=True)
    if before:
        pieces = [p for p in pieces if (p.get("updated_at") or "") < before]
    page = pieces[:PAGE_SIZE]
    return {"pieces": [piece_view(p, full=False) for p in page],
            "next": page[-1]["updated_at"] if len(pieces) > PAGE_SIZE else None}


@app.post("/api/pieces")
def create_piece(body: PieceCreate, _: User, store: StoreDep):
    date = today()
    skill = None
    title = body.title
    if body.exercise_id:
        ex = craft.EXERCISES_BY_ID.get(body.exercise_id)
        if not ex:
            raise HTTPException(404, "Exercise not found")
        skill, title = ex["skill"], title or ex["title"]
    elif body.prompt_id:
        pr = store.get("prompts", parse_date(body.prompt_id))
        if not pr:
            raise HTTPException(404, "Prompt not found")
        skill, title = pr.get("skill"), title or f"Prompt, {_pretty_date(body.prompt_id)}"
    ts = utc_now()
    doc = {
        "title": title or f"{body.kind.capitalize()}, {_pretty_date(date)}",
        "kind": body.kind, "body": body.body, "words": ai.word_count(body.body), "skill": skill,
        "prompt_id": body.prompt_id, "exercise_id": body.exercise_id, "created_at": ts, "updated_at": ts,
        "date": date, "self_rating": None, "version_count": 0,
    }
    pid = new_id()
    store.set("pieces", pid, doc)
    return piece_view({**doc, "id": pid})


@app.get("/api/pieces/{piece_id}")
def get_piece(piece_id: str, _: User, store: StoreDep):
    p = load_piece(store, piece_id)
    versions = sorted(store.list(f"pieces/{piece_id}/versions"), key=lambda v: v.get("n", 0))
    feedback = sorted(store.list("feedback", where=[("piece_id", "==", piece_id)]),
                      key=lambda f: f.get("created_at", ""), reverse=True)
    return {**piece_view(p), "task": piece_task(store, p), "versions": versions, "feedback": feedback}


@app.patch("/api/pieces/{piece_id}")
def update_piece(piece_id: str, body: PieceUpdate, _: User, store: StoreDep):
    load_piece(store, piece_id)
    fields = body.model_dump(exclude_none=True)
    if "body" in fields:
        fields["words"] = ai.word_count(fields["body"])
    fields["updated_at"] = utc_now()
    store.set("pieces", piece_id, fields, merge=True)
    return piece_view(load_piece(store, piece_id), full=False)


def _add_version(store: Store, piece_id: str, body: str, source: str) -> dict:
    p = load_piece(store, piece_id)
    n = (p.get("version_count") or 0) + 1
    v = {"n": n, "body": body, "words": ai.word_count(body), "source": source, "created_at": utc_now()}
    store.set(f"pieces/{piece_id}/versions", str(n), v)
    store.set("pieces", piece_id, {"version_count": n}, merge=True)
    return v


@app.post("/api/pieces/{piece_id}/versions")
def save_version(piece_id: str, _: User, store: StoreDep):
    p = load_piece(store, piece_id)
    return _add_version(store, piece_id, p.get("body", ""), "me")


@app.delete("/api/pieces/{piece_id}")
def delete_piece(piece_id: str, _: User, store: StoreDep):
    load_piece(store, piece_id)
    for v in store.list(f"pieces/{piece_id}/versions"):
        store.delete(f"pieces/{piece_id}/versions", v["id"])
    for f in store.list("feedback", where=[("piece_id", "==", piece_id)]):
        store.delete("feedback", f["id"])
    # Minutes you wrote still count; the sessions just lose their link.
    for s in store.list("sessions", where=[("piece_id", "==", piece_id)]):
        store.set("sessions", s["id"], {"piece_id": None}, merge=True)
    store.delete("pieces", piece_id)
    return {"deleted": piece_id}


class SelfRating(Body):
    rating: Literal["missed", "partly", "nailed"]


@app.post("/api/pieces/{piece_id}/self-rating")
def self_rate(piece_id: str, body: SelfRating, _: User, store: StoreDep):
    p = load_piece(store, piece_id)
    store.set("pieces", piece_id, {"self_rating": body.rating}, merge=True)
    if p.get("skill"):
        ex = craft.EXERCISES_BY_ID.get(p.get("exercise_id") or "")
        item = {"date": today(), "at": utc_now(), "rating": body.rating, "source": "self",
                "type": ex["type"] if ex else p.get("kind"), "piece_id": piece_id}
        store.set("skills", p["skill"], craft.add_evidence(store.get("skills", p["skill"]), item))
    return piece_view(load_piece(store, piece_id), full=False)


# ---------- endpoints: sessions ----------

class SessionStart(Body):
    piece_id: str


class SessionUpdate(Body):
    words_added: int | None = Field(default=None, ge=-1_000_000, le=1_000_000)
    minutes: float | None = Field(default=None, ge=0, le=MAX_SESSION_MINUTES)
    finish: bool = False


class ManualSession(Body):
    minutes: float = Field(gt=0, le=MAX_SESSION_MINUTES)
    date: str | None = None
    piece_id: str | None = None
    words: int | None = Field(default=None, ge=0, le=100_000)


@app.post("/api/sessions")
def start_session(body: SessionStart, _: User, store: StoreDep):
    load_piece(store, body.piece_id)
    sid = new_id()
    doc = {"date": today(), "piece_id": body.piece_id, "started_at": utc_now(), "ended_at": None,
           "minutes": 0, "words_added": 0, "manual": False, "finished": False}
    store.set("sessions", sid, doc)
    return {**doc, "id": sid}


@app.patch("/api/sessions/{session_id}")
def update_session(session_id: str, body: SessionUpdate, _: User, store: StoreDep):
    s = store.get("sessions", session_id)
    if not s:
        raise HTTPException(404, "Session not found")
    ended = datetime.datetime.now(datetime.timezone.utc)
    elapsed = (ended - datetime.datetime.fromisoformat(s["started_at"])).total_seconds() / 60
    minutes = min(elapsed, MAX_SESSION_MINUTES)
    if body.minutes is not None:
        minutes = min(minutes, body.minutes)
    fields = {"ended_at": ended.isoformat(), "minutes": round(max(0.0, minutes), 1)}
    if body.words_added is not None:
        fields["words_added"] = body.words_added
    if body.finish:
        fields["finished"] = True
    store.set("sessions", session_id, fields, merge=True)
    if body.finish and s.get("piece_id"):
        p = store.get("pieces", s["piece_id"])
        if p and p.get("skill"):
            sk = store.get("skills", p["skill"]) or {"status": "unknown", "evidence": []}
            if (sk.get("last_practiced") or "") < s["date"]:
                store.set("skills", p["skill"], {**sk, "last_practiced": s["date"]})
    day = recompute_day(store, s["date"])
    return {"session": {**s, **fields, "id": session_id}, "day": day}


@app.post("/api/sessions/manual")
def manual_session(body: ManualSession, _: User, store: StoreDep):
    date = parse_date(body.date) if body.date else today()
    if date > today():
        raise HTTPException(422, "Can't log minutes in the future")
    sid = new_id()
    doc = {"date": date, "piece_id": body.piece_id, "started_at": None, "ended_at": None,
           "minutes": round(body.minutes, 1), "words_added": body.words or 0, "manual": True, "finished": True,
           "created_at": now().isoformat()}
    store.set("sessions", sid, doc)
    return {"session": {**doc, "id": sid}, "day": recompute_day(store, date)}


@app.delete("/api/sessions/manual/last")
def undo_manual_session(_: User, store: StoreDep, date: str | None = None):
    """Undo the most recent logged-by-hand writing on a day (today by default)."""
    date = parse_date(date) if date else today()
    manual = [x for x in store.list("sessions", where=[("date", "==", date)]) if x.get("manual")]
    if not manual:
        raise HTTPException(404, "Nothing logged by hand on that day")
    last = max(manual, key=lambda x: x.get("created_at") or "")
    store.delete("sessions", last["id"])
    return {"removed_minutes": last.get("minutes", 0), "day": recompute_day(store, date)}


# ---------- endpoints: tutor ----------

class TutorRequest(Body):
    mode: Literal["critique", "edit"]
    tone: Literal["gentle", "workshop", "brutal"]
    question: str | None = Field(default=None, max_length=1000)
    selection: str | None = Field(default=None, max_length=60_000)


def word_diff(before: str, after: str) -> list[list[str]]:
    a, b = re.findall(r"\s+|[^\s]+", before), re.findall(r"\s+|[^\s]+", after)
    out: list[list[str]] = []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if op == "equal":
            out.append(["=", "".join(a[i1:i2])])
        else:
            if i2 > i1:
                out.append(["-", "".join(a[i1:i2])])
            if j2 > j1:
                out.append(["+", "".join(b[j1:j2])])
    return out


@app.post("/api/pieces/{piece_id}/tutor")
def ask_tutor(piece_id: str, body: TutorRequest, _: User, store: StoreDep):
    p = load_piece(store, piece_id)
    text = (body.selection or p.get("body", "")).strip()
    if not text:
        raise HTTPException(422, "There's nothing to read yet.")
    if ai.word_count(text) > ai.MAX_TUTOR_WORDS:
        raise HTTPException(422, f"The tutor reads up to {ai.MAX_TUTOR_WORDS:,} words at a time. Select a passage.")
    date = today()
    if len(store.list("feedback", where=[("date", "==", date)])) >= TUTOR_CALLS_PER_DAY:
        raise HTTPException(429, f"That's {TUTOR_CALLS_PER_DAY} tutor calls today. More tomorrow.")
    check_spend(store)

    skill = p.get("skill")
    skill_doc = store.get("skills", skill) if skill else None
    try:
        data, meta = ai.tutor(
            body=text, mode=body.mode, tone=body.tone, kind=p.get("kind", "free"), task=piece_task(store, p),
            skill_label=craft.SKILL_LABELS.get(skill or ""), self_rating=p.get("self_rating"),
            evidence=(skill_doc or {}).get("evidence") or [], question=body.question,
        )
    except ai.AIUnavailable as e:
        raise HTTPException(503, str(e))
    record_usage(store, meta)
    log.info("tutor piece=%s mode=%s in=%s out=%s", piece_id, body.mode, meta["input_tokens"], meta["output_tokens"])

    fid = new_id()
    fb = {
        "piece_id": piece_id, "version": p.get("version_count") or 0, "mode": body.mode, "tone": body.tone,
        "question": body.question, "selection": bool(body.selection), "self_rating": p.get("self_rating"),
        "skill": skill, "date": date, "created_at": utc_now(), "accepted": False, **data, **meta,
    }
    if body.mode == "edit":
        fb["original_body"] = text
        fb["diff"] = word_diff(text, data["edited_body"])
    store.set("feedback", fid, fb)
    store.set("meta", "settings", {"tutor_mode": body.mode, "tutor_tone": body.tone}, merge=True)
    if skill:
        ex = craft.EXERCISES_BY_ID.get(p.get("exercise_id") or "")
        item = {"date": date, "at": utc_now(), "rating": data["rating"], "source": "tutor",
                "type": ex["type"] if ex else p.get("kind"), "piece_id": piece_id}
        store.set("skills", skill, craft.add_evidence(skill_doc, item))
    return {**fb, "id": fid}


@app.post("/api/feedback/{feedback_id}/accept")
def accept_edit(feedback_id: str, _: User, store: StoreDep):
    fb = store.get("feedback", feedback_id)
    if not fb or fb.get("mode") != "edit":
        raise HTTPException(404, "Edit not found")
    if fb.get("accepted"):
        raise HTTPException(409, "Already saved as a version")
    if fb.get("selection"):
        raise HTTPException(422, "This edit covers a selection; copy the parts you want instead.")
    p = load_piece(store, fb["piece_id"])
    if not p.get("version_count"):
        _add_version(store, p["id"], p.get("body", ""), "me")  # keep the original
    v = _add_version(store, p["id"], fb["edited_body"], "tutor_edit")
    store.set("pieces", p["id"], {"body": fb["edited_body"], "words": v["words"], "updated_at": utc_now()}, merge=True)
    store.set("feedback", feedback_id, {"accepted": True}, merge=True)
    return {"version": v, "piece": piece_view(load_piece(store, p["id"]))}


# ---------- endpoints: prompts, exercises, skills ----------

def _skills(store: Store) -> dict[str, dict]:
    return {d["id"]: d for d in store.list("skills")}


def _exercise_usage(store: Store) -> tuple[dict[str, int], dict[str, str]]:
    counts: dict[str, int] = {}
    last: dict[str, str] = {}
    for p in store.list("pieces", where=[("kind", "==", "exercise")]):
        eid = p.get("exercise_id")
        if eid:
            counts[eid] = counts.get(eid, 0) + 1
            last[eid] = max(last.get(eid, ""), p.get("date") or "")
    return counts, last


def _current_book(store: Store) -> dict | None:
    reading = [b for b in store.list("books", where=[("status", "==", "reading")])]
    reading.sort(key=lambda b: b.get("last_logged") or b.get("started") or "", reverse=True)
    return reading[0] if reading else None


def _write_prompt(store: Store, date: str, skill: str | None, previous: str | None = None) -> dict:
    """Prompt text from Claude when available and under the cap, else the built-in bank."""
    fallback = dict(craft.FALLBACK_PROMPTS[skill])
    if skill is None or not ai.ai_available():
        return {**fallback, "model": None, "generated": False}
    if month_usage(store)["cost_usd"] >= get_settings(store)["spend_cap_usd"]:
        return {**fallback, "model": None, "generated": False}
    recent = [p.get("text", "") for p in store.list("prompts", where=[("date", "<", date), ("date", ">=", shift(date, -14))])]
    if previous:
        recent.append(previous)
    status_ = (store.get("skills", skill) or {}).get("status", "unknown")
    try:
        out, meta = ai.daily_prompt(skill, craft.SKILL_LABELS[skill], status_, _current_book(store), recent)
    except ai.AIUnavailable:
        return {**fallback, "model": None, "generated": False}
    record_usage(store, meta)
    return {**out, "model": meta["model"], "generated": True, "cost_usd": meta["cost_usd"]}


def get_plan(store: Store, date: str) -> dict:
    """Today's prompt and exercise. Created on first open of the day, then fixed."""
    plan = store.get("prompts", date)
    if plan:
        return plan
    s = get_settings(store)
    rest = datetime.date.fromisoformat(date).weekday() == s["rest_day"]
    yesterday = store.get("prompts", shift(date, -1)) or {}
    avoid = {yesterday.get("skill"), yesterday.get("exercise_skill")} - {None}
    if rest:
        skill, ex = None, None
    else:
        skill, ex_skill = craft.choose_skills(_skills(store), date, avoid=avoid, n=2)
        counts, last = _exercise_usage(store)
        ex = craft.choose_exercise(ex_skill, counts, last)
    plan = {"date": date, "skill": skill, "rest_day": rest, "regenerations": 0,
            "exercise_id": ex["id"] if ex else None, "exercise_skill": ex["skill"] if ex else None,
            **_write_prompt(store, date, skill)}
    store.set("prompts", date, plan)
    return {**plan, "id": date}


def plan_view(plan: dict) -> dict:
    ex = craft.EXERCISES_BY_ID.get(plan.get("exercise_id") or "")
    return {
        "date": plan["date"], "rest_day": plan.get("rest_day", False),
        "prompt": {"text": plan.get("text"), "constraint": plan.get("constraint"), "criterion": plan.get("criterion"),
                   "skill": plan.get("skill"), "skill_label": craft.SKILL_LABELS.get(plan.get("skill") or ""),
                   "generated": plan.get("generated", False),
                   "regenerations_left": PROMPT_REGENERATIONS_PER_DAY - plan.get("regenerations", 0)},
        "exercise": {**ex, "skill_label": craft.SKILL_LABELS[ex["skill"]]} if ex else None,
    }


@app.get("/api/prompts/{date}")
def get_prompt(date: str, _: User, store: StoreDep):
    plan = store.get("prompts", parse_date(date))
    if not plan:
        raise HTTPException(404, "No prompt for that day")
    return plan_view(plan)


@app.post("/api/prompts/today/regenerate")
def regenerate_prompt(_: User, store: StoreDep):
    date = today()
    plan = get_plan(store, date)
    if plan.get("regenerations", 0) >= PROMPT_REGENERATIONS_PER_DAY:
        raise HTTPException(429, "That's three new prompts today. Write one of them!")
    skill = plan.get("skill")
    new = _write_prompt(store, date, skill, previous=plan.get("text"))
    if not new.get("generated") and skill is not None:
        # No AI: rotate through other skills' built-in prompts instead.
        keys = craft.SKILL_KEYS
        nxt = keys[(keys.index(skill) + plan.get("regenerations", 0) + 1) % len(keys)]
        new = {**craft.FALLBACK_PROMPTS[nxt], "model": None, "generated": False}
        plan["skill"] = nxt
    plan.update(new)
    plan["regenerations"] = plan.get("regenerations", 0) + 1
    store.set("prompts", date, {k: v for k, v in plan.items() if k != "id"})
    return plan_view(plan)


@app.get("/api/exercises")
def list_exercises(_: User, skill: str | None = None):
    items = [e for e in craft.EXERCISES if not skill or e["skill"] == skill]
    return {"exercises": [{**e, "skill_label": craft.SKILL_LABELS[e["skill"]]} for e in items]}


@app.get("/api/skills")
def list_skills(_: User, store: StoreDep):
    docs = _skills(store)
    skills = []
    for key, label in craft.SKILLS:
        d = docs.get(key) or {}
        ev = d.get("evidence") or []
        skills.append({"key": key, "label": label, "status": d.get("status", "unknown"),
                       "last_practiced": d.get("last_practiced"), "evidence": ev[-10:]})
    # How often your self-rating matched the tutor's rating.
    pairs = [(f.get("self_rating"), f.get("rating")) for f in store.list("feedback") if f.get("self_rating")]
    agree = {"rated": len(pairs), "matched": sum(a == b for a, b in pairs)}
    return {"skills": skills, "agreement": agree}


# ---------- endpoints: today ----------

@app.get("/api/today")
def get_today(_: User, store: StoreDep):
    date = today()
    s = get_settings(store)
    plan = get_plan(store, date)
    book = _current_book(store)
    todays = [p for p in store.list("pieces", where=[("date", "==", date)])]
    todays.sort(key=lambda p: p.get("updated_at") or "", reverse=True)
    return {
        "date": date,
        "goals": {"write_minutes": s["write_minutes"], "pages": s["pages"]},
        "day": get_day(store, date),
        **plan_view(plan),
        "book": book_view(book) if book else None,
        "pieces_today": [piece_view(p, full=False) for p in todays],
        "ai_available": ai.ai_available(),
    }


# ---------- endpoints: books ----------

def book_view(b: dict) -> dict:
    out = {k: b.get(k) for k in ("id", "title", "author", "total_pages", "status", "current_page",
                                 "started", "finished", "note", "created_at", "last_logged")}
    out["current_page"] = out["current_page"] or 0
    return out


def load_book(store: Store, book_id: str) -> dict:
    b = store.get("books", book_id)
    if not b:
        raise HTTPException(404, "Book not found")
    return b


class BookCreate(Body):
    title: str = Field(min_length=1, max_length=300)
    author: str | None = Field(default=None, max_length=200)
    total_pages: int | None = Field(default=None, ge=1, le=20_000)
    status: Literal["reading", "want", "finished"] = "reading"
    current_page: int = Field(default=0, ge=0, le=20_000)


class BookUpdate(Body):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    author: str | None = Field(default=None, max_length=200)
    total_pages: int | None = Field(default=None, ge=1, le=20_000)
    status: Literal["reading", "want", "finished"] | None = None
    current_page: int | None = Field(default=None, ge=0, le=20_000)
    note: str | None = Field(default=None, max_length=5000)


class ReadingLog(Body):
    to_page: int | None = Field(default=None, ge=0, le=20_000)
    pages: int | None = Field(default=None, ge=1, le=5000)
    minutes: int | None = Field(default=None, ge=0, le=1440)
    date: str | None = None


def _status_dates(b: dict, status_: str) -> dict:
    out = {}
    if status_ == "reading" and not b.get("started"):
        out["started"] = today()
    if status_ == "finished":
        out["finished"] = b.get("finished") or today()
        if b.get("total_pages"):
            out["current_page"] = b["total_pages"]
    return out


@app.get("/api/books")
def list_books(_: User, store: StoreDep):
    books = [book_view(b) for b in store.list("books")]
    books.sort(key=lambda b: (b.get("last_logged") or b.get("finished") or b.get("created_at") or ""), reverse=True)
    return {"books": books}


@app.post("/api/books")
def add_book(body: BookCreate, _: User, store: StoreDep):
    doc = {**body.model_dump(), "created_at": utc_now(), "started": None, "finished": None, "note": None}
    doc.update(_status_dates(doc, body.status))
    bid = new_id()
    store.set("books", bid, doc)
    return book_view({**doc, "id": bid})


@app.patch("/api/books/{book_id}")
def update_book(book_id: str, body: BookUpdate, _: User, store: StoreDep):
    b = load_book(store, book_id)
    fields = body.model_dump(exclude_none=True)
    if "status" in fields:
        fields.update(_status_dates({**b, **fields}, fields["status"]))
    store.set("books", book_id, fields, merge=True)
    return book_view(load_book(store, book_id))


@app.delete("/api/books/{book_id}")
def delete_book(book_id: str, _: User, store: StoreDep):
    load_book(store, book_id)
    dates = set()
    for lg in store.list("reading_logs", where=[("book_id", "==", book_id)]):
        dates.add(lg["date"])
        store.delete("reading_logs", lg["id"])
    store.delete("books", book_id)
    for d in dates:
        recompute_day(store, d)
    return {"deleted": book_id}


@app.post("/api/books/{book_id}/logs")
def log_reading(book_id: str, body: ReadingLog, _: User, store: StoreDep):
    b = load_book(store, book_id)
    date = parse_date(body.date) if body.date else today()
    if date > today():
        raise HTTPException(422, "Can't log reading in the future")
    start = b.get("current_page") or 0
    if body.to_page is not None:
        end = body.to_page
    elif body.pages is not None:
        end = start + body.pages
    else:
        raise HTTPException(422, "Give the page you're on, or pages read")
    if b.get("total_pages"):
        end = min(end, b["total_pages"])
    pages = end - start
    if pages <= 0:
        raise HTTPException(422, f"You were already on page {start}.")
    lid = new_id()
    entry = {"book_id": book_id, "date": date, "from_page": start, "to_page": end, "pages": pages,
             "minutes": body.minutes, "created_at": utc_now()}
    store.set("reading_logs", lid, entry)
    fields = {"current_page": end, "last_logged": date}
    if b.get("status") != "reading":
        fields["status"] = "reading"
        fields.update(_status_dates(b, "reading"))
    store.set("books", book_id, fields, merge=True)
    book = book_view(load_book(store, book_id))
    return {"log": {**entry, "id": lid}, "book": book, "day": recompute_day(store, date),
            "can_finish": bool(b.get("total_pages") and end >= b["total_pages"])}


@app.get("/api/books/{book_id}/logs")
def book_logs(book_id: str, _: User, store: StoreDep):
    load_book(store, book_id)
    logs = sorted(store.list("reading_logs", where=[("book_id", "==", book_id)]),
                  key=lambda x: (x["date"], x.get("created_at", "")), reverse=True)
    return {"logs": logs}


# ---------- endpoints: calendar, stats, challenge ----------

@app.get("/api/days")
def days(_: User, store: StoreDep, start: str = Query(...), end: str = Query(...)):
    start, end = parse_date(start), parse_date(end)
    if start > end or (datetime.date.fromisoformat(end) - datetime.date.fromisoformat(start)).days > 400:
        raise HTTPException(422, "Bad range")
    return {"days": sorted(list_days(store, start, end).values(), key=lambda d: d["date"])}


@app.get("/api/integrations/days")
def integration_days(
    _: Annotated[str, Depends(require_service)], store: StoreDep, start: str = Query(...), end: str = Query(...),
):
    """Daily writing totals only (no piece text), for the Silber goals dashboard."""
    start, end = parse_date(start), parse_date(end)
    if start > end or (datetime.date.fromisoformat(end) - datetime.date.fromisoformat(start)).days > 400:
        raise HTTPException(422, "Bad range")
    days = sorted(list_days(store, start, end).values(), key=lambda d: d["date"])
    return {"days": [
        {k: d[k] for k in ("date", "write_minutes", "words", "write_done")}
        for d in days if d["write_minutes"] or d["words"] or d["write_done"]
    ]}


@app.get("/api/days/{date}/detail")
def day_detail(date: str, _: User, store: StoreDep):
    date = parse_date(date)
    sessions = store.list("sessions", where=[("date", "==", date)])
    piece_ids = {s.get("piece_id") for s in sessions} - {None}
    pieces = [p for p in store.list("pieces", where=[("date", "==", date)])]
    pieces += [p for pid in piece_ids if (p := store.get("pieces", pid)) and p["date"] != date]
    logs = store.list("reading_logs", where=[("date", "==", date)])
    books = {b["id"]: b for b in store.list("books")}
    return {
        "day": get_day(store, date),
        "pieces": [piece_view(p, full=False) for p in pieces],
        "reading": [{**lg, "title": books.get(lg["book_id"], {}).get("title")} for lg in logs],
    }


@app.get("/api/stats")
def stats(_: User, store: StoreDep, period: Literal["week", "month"] = "week", date: str | None = None):
    end_date = parse_date(date) if date else today()
    d = datetime.date.fromisoformat(end_date)
    if period == "week":
        start = d - datetime.timedelta(days=d.weekday())
        end = start + datetime.timedelta(days=6)
    else:
        start = d.replace(day=1)
        end = (start + datetime.timedelta(days=32)).replace(day=1) - datetime.timedelta(days=1)
    s = get_settings(store)
    t = today()
    all_days = list_days(store, shift(t, -400), t)
    in_range = [v for k, v in all_days.items() if start.isoformat() <= k <= end.isoformat()]
    write_cur, write_best = streak(all_days, "write_done", t, s["rest_day"])
    read_cur, read_best = streak(all_days, "read_done", t, s["rest_day"])
    return {
        "period": period, "start": start.isoformat(), "end": end.isoformat(),
        "minutes": round(sum(x["write_minutes"] for x in in_range), 1),
        "words": sum(x["words"] for x in in_range),
        "pages": sum(x["pages"] for x in in_range),
        "write_days": sum(x["write_done"] for x in in_range),
        "read_days": sum(x["read_done"] for x in in_range),
        "streaks": {"write": {"current": write_cur, "best": write_best},
                    "read": {"current": read_cur, "best": read_best}},
    }


CHALLENGE_RULES = [
    {"key": "write", "label": "Write", "auto": "write_done"},
    {"key": "read", "label": "Read", "auto": "read_done"},
]


def challenge_attempts(store: Store, s: dict) -> list[dict]:
    """Attempts with the current one last. Before any restart, the start comes from settings."""
    rec = store.get("meta", "challenge") or {}
    return rec.get("attempts") or [{"start": s["challenge_start"]}]


def challenge_view(store: Store) -> dict:
    """The whole run, jake77 style: every day from the first attempt to the current
    attempt's end, each done/missed/today/future (or none between a reset and the
    restart). A day counts when both goals are met, by logged minutes and pages or by a
    tick. Nothing resets by itself: a miss marks the attempt broken and you decide."""
    s = get_settings(store)
    length = int(s["challenge_days"])
    attempts = challenge_attempts(store, s)
    current = attempts[-1]
    cur_end = shift(current["start"], length - 1)
    t = today()
    stored = list_days(store, attempts[0]["start"], cur_end)

    def attempt_for(date: str) -> int | None:
        for i in range(len(attempts) - 1, -1, -1):
            a = attempts[i]
            if a["start"] <= date and (not a.get("ended") or date <= a["ended"]):
                return i
        return None

    days, d = [], attempts[0]["start"]
    while d <= cur_end:
        v = stored.get(d) or {}
        ticks = v.get("challenge") or {}
        rules = {}
        for r in CHALLENGE_RULES:
            auto = bool(v.get(r["auto"]))
            rules[r["key"]] = {"met": auto or ticks.get(r["key"]) is True, "auto": auto, "manual": ticks.get(r["key"]) is True}
        all_met = all(x["met"] for x in rules.values())
        i = attempt_for(d)
        if i is None:
            status = "none"
        elif d > t:
            status = "future"
        elif d == t:
            status = "done" if all_met else "today"
        else:
            status = "done" if all_met else "missed"
        days.append({"date": d, "status": status, "rules": rules,
                     "write_minutes": v.get("write_minutes", 0), "pages": v.get("pages", 0),
                     "attempt": i + 1 if i is not None else None,
                     "day_number": (datetime.date.fromisoformat(d) - datetime.date.fromisoformat(attempts[i]["start"])).days + 1
                     if i is not None else None})
        d = shift(d, 1)

    n = len(attempts)
    mine = [x for x in days if x["attempt"] == n]
    misses = [{"date": x["date"], "rules": [r["label"] for r in CHALLENGE_RULES if not x["rules"][r["key"]]["met"]]}
              for x in mine if x["status"] == "missed"]
    if t < current["start"]:
        status, day_number = "upcoming", 0
    elif misses:
        status = "broken"
        day_number = (datetime.date.fromisoformat(min(t, cur_end)) - datetime.date.fromisoformat(current["start"])).days + 1
    elif t > cur_end:
        status, day_number = "complete", length
    else:
        status = "active"
        day_number = (datetime.date.fromisoformat(t) - datetime.date.fromisoformat(current["start"])).days + 1
    streak = 0
    for x in reversed([x for x in mine if x["date"] < t]):
        if x["status"] != "done":
            break
        streak += 1
    if any(x["date"] == t and x["status"] == "done" for x in mine):
        streak += 1
    return {
        "name": f"{length}-day challenge", "length": length, "today": t,
        "rules": [{"key": r["key"], "label": r["label"]} for r in CHALLENGE_RULES],
        "goals": {"write_minutes": s["write_minutes"], "pages": s["pages"]},
        "attempt": {"number": n, "start": current["start"], "end": cur_end},
        "attempts": attempts, "status": status, "day_number": day_number, "streak": streak,
        "days_done": sum(1 for x in mine if x["status"] == "done"),
        "misses": misses, "days": days,
    }


@app.get("/api/challenge")
def challenge(_: User, store: StoreDep):
    return challenge_view(store)


class ChallengeCheckin(Body):
    read: bool | None = None
    write: bool | None = None


@app.patch("/api/challenge/days/{date}")
def challenge_checkin(date: str, body: ChallengeCheckin, _: User, store: StoreDep):
    """Tick a goal by hand, for days you did it but didn't log it here."""
    date = parse_date(date)
    view = challenge_view(store)
    day = next((x for x in view["days"] if x["date"] == date), None)
    if day is None or day["status"] in ("none", "future"):
        raise HTTPException(422, "That day isn't part of the challenge")
    current = get_day(store, date)["challenge"]
    for k in ("read", "write"):
        v = getattr(body, k)
        if v is not None:
            current[k] = True if v else None
    store.set("days", date, {"date": date, "challenge": current}, merge=True)
    return challenge_view(store)


class ChallengeReset(Body):
    start: str


@app.post("/api/challenge/reset")
def challenge_reset(body: ChallengeReset, _: User, store: StoreDep):
    """End the current attempt the day before `start` and begin a new one on `start`."""
    start = parse_date(body.start)
    if start < today() or start > shift(today(), 1):
        raise HTTPException(422, "Restart today or tomorrow")
    s = get_settings(store)
    attempts = [dict(a) for a in challenge_attempts(store, s)]
    current = attempts[-1]
    if start < current["start"]:
        raise HTTPException(422, "A restart can't begin before the current attempt did")
    if start > current["start"]:
        current["ended"] = shift(start, -1)
        attempts.append({"start": start})
        store.set("meta", "challenge", {"attempts": attempts})
    return challenge_view(store)


# ---------- endpoints: settings, export, delete ----------

class SettingsUpdate(Body):
    write_minutes: int | None = Field(default=None, ge=1, le=600)
    pages: int | None = Field(default=None, ge=1, le=1000)
    rest_day: int | None = Field(default=None, ge=-1, le=6)  # -1 = no rest day
    writing_time: str | None = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    challenge_start: str | None = None
    challenge_days: int | None = Field(default=None, ge=1, le=365)
    spend_cap_usd: float | None = Field(default=None, ge=0, le=200)
    tutor_mode: Literal["critique", "edit"] | None = None
    tutor_tone: Literal["gentle", "workshop", "brutal"] | None = None


@app.get("/api/settings")
def settings(_: User, store: StoreDep):
    return {**get_settings(store), "usage": month_usage(store), "ai_available": ai.ai_available()}


@app.patch("/api/settings")
def update_settings(body: SettingsUpdate, _: User, store: StoreDep):
    fields = body.model_dump(exclude_none=True)
    if "challenge_start" in fields:
        fields["challenge_start"] = parse_date(fields["challenge_start"])
        # A new start date starts the challenge over from it, dropping earlier restarts.
        if fields["challenge_start"] != get_settings(store)["challenge_start"]:
            store.delete("meta", "challenge")
    store.set("meta", "settings", fields, merge=True)
    if {"write_minutes", "pages"} & fields.keys():
        for d in list_days(store, shift(today(), -400), today()):
            recompute_day(store, d)
    return {**get_settings(store), "usage": month_usage(store), "ai_available": ai.ai_available()}


EXPORT_COLLECTIONS = ("pieces", "sessions", "feedback", "prompts", "skills", "books", "reading_logs",
                      "days", "meta", "usage")


def _slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (s or "untitled").lower()).strip("-")[:60] or "untitled"


@app.get("/api/export")
def export(_: User, store: StoreDep):
    data = {c: store.list(c) for c in EXPORT_COLLECTIONS}
    for p in data["pieces"]:
        p["versions"] = store.list(f"pieces/{p['id']}/versions")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("inkwell.json", json.dumps(data, indent=1, ensure_ascii=False, default=str))
        for p in data["pieces"]:
            name = f"pieces/{p.get('date', '')}-{_slug(p.get('title', ''))}-{p['id'][:6]}.md"
            z.writestr(name, f"# {p.get('title', '')}\n\n{p.get('body', '')}\n")
    filename = f"inkwell-export-{today()}.zip"
    return Response(buf.getvalue(), media_type="application/zip",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"'})


class DeleteAll(Body):
    confirm: str


@app.post("/api/delete-all")
def delete_all(body: DeleteAll, _: User, store: StoreDep):
    if body.confirm != "DELETE":
        raise HTTPException(422, "Type DELETE to confirm")
    count = 0
    for c in EXPORT_COLLECTIONS:
        for doc in store.list(c):
            if c == "pieces":
                for v in store.list(f"pieces/{doc['id']}/versions"):
                    store.delete(f"pieces/{doc['id']}/versions", v["id"])
            store.delete(c, doc["id"])
            count += 1
    return {"deleted": count}
