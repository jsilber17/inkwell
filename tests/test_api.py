import datetime

import pytest
from fastapi.testclient import TestClient

from api import ai, craft, main
from api.auth import require_user
from api.store import MemoryStore

TODAY = "2026-12-15"  # a Tuesday


@pytest.fixture
def store():
    return MemoryStore()


@pytest.fixture
def client(store, monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.setattr(main, "today", lambda: TODAY)
    main.app.dependency_overrides[main.get_store] = lambda: store
    main.app.dependency_overrides[require_user] = lambda: "me@example.com"
    yield TestClient(main.app)
    main.app.dependency_overrides.clear()


def test_requires_auth():
    main.app.dependency_overrides.clear()
    r = TestClient(main.app).get("/api/today")
    assert r.status_code == 401


def test_today_creates_stable_plan(client):
    t = client.get("/api/today").json()
    assert t["prompt"]["skill"] in craft.SKILL_KEYS
    assert t["exercise"]["skill"] != t["prompt"]["skill"]
    assert t["goals"] == {"write_minutes": 20, "pages": 10}
    again = client.get("/api/today").json()
    assert again["prompt"] == t["prompt"] and again["exercise"]["id"] == t["exercise"]["id"]


def test_rest_day_is_free_write(client, monkeypatch):
    monkeypatch.setattr(main, "today", lambda: "2026-12-20")  # Sunday
    t = client.get("/api/today").json()
    assert t["rest_day"] and t["prompt"]["skill"] is None and t["exercise"] is None


def test_regenerate_limit(client):
    client.get("/api/today")
    skills = {client.post("/api/prompts/today/regenerate").json()["prompt"]["skill"] for _ in range(3)}
    assert len(skills) >= 2
    assert client.post("/api/prompts/today/regenerate").status_code == 429


def test_piece_session_and_day_totals(client, store):
    plan = client.get("/api/today").json()
    p = client.post("/api/pieces", json={"kind": "prompt", "prompt_id": TODAY}).json()
    assert p["skill"] == plan["prompt"]["skill"] and p["title"].startswith("Prompt")
    s = client.post("/api/sessions", json={"piece_id": p["id"]}).json()
    # Pretend the session started 25 minutes ago.
    started = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(minutes=25)
    store.set("sessions", s["id"], {"started_at": started.isoformat()}, merge=True)
    client.patch(f"/api/pieces/{p['id']}", json={"body": "The house breathed at night."})
    r = client.patch(f"/api/sessions/{s['id']}", json={"words_added": 5, "finish": True}).json()
    assert 24.9 <= r["session"]["minutes"] <= 25.2
    assert r["day"]["write_done"] and r["day"]["words"] == 5
    assert store.get("skills", p["skill"])["last_practiced"] == TODAY
    listed = client.get("/api/pieces", params={"q": "breathed"}).json()["pieces"]
    assert [x["id"] for x in listed] == [p["id"]] and listed[0]["words"] == 5


def test_client_minutes_cannot_exceed_elapsed(client):
    p = client.post("/api/pieces", json={"kind": "free"}).json()
    s = client.post("/api/sessions", json={"piece_id": p["id"]}).json()
    r = client.patch(f"/api/sessions/{s['id']}", json={"minutes": 90}).json()
    assert r["session"]["minutes"] < 1


def test_manual_minutes(client):
    r = client.post("/api/sessions/manual", json={"minutes": 20}).json()
    assert r["day"]["write_done"]
    assert client.post("/api/sessions/manual", json={"minutes": 5, "date": "2027-01-01"}).status_code == 422


def test_reading_log_and_finish(client):
    b = client.post("/api/books", json={"title": "The Haunting of Hill House", "author": "Shirley Jackson",
                                         "total_pages": 246, "current_page": 100}).json()
    assert b["started"] == TODAY
    r = client.post(f"/api/books/{b['id']}/logs", json={"to_page": 112}).json()
    assert r["log"]["pages"] == 12 and r["day"]["read_done"] and not r["can_finish"]
    assert client.post(f"/api/books/{b['id']}/logs", json={"to_page": 110}).status_code == 422
    r = client.post(f"/api/books/{b['id']}/logs", json={"to_page": 400}).json()
    assert r["book"]["current_page"] == 246 and r["can_finish"]
    done = client.patch(f"/api/books/{b['id']}", json={"status": "finished"}).json()
    assert done["finished"] == TODAY
    assert client.get("/api/today").json()["book"] is None


def test_self_rating_adds_evidence_but_not_status(client, store):
    ex = craft.EXERCISES[0]
    p = client.post("/api/pieces", json={"kind": "exercise", "exercise_id": ex["id"]}).json()
    client.post(f"/api/pieces/{p['id']}/self-rating", json={"rating": "nailed"})
    sk = store.get("skills", ex["skill"])
    assert sk["evidence"][-1]["source"] == "self" and sk["status"] == "unknown"


def test_tutor_without_key_is_503(client):
    p = client.post("/api/pieces", json={"kind": "free", "body": "Words."}).json()
    r = client.post(f"/api/pieces/{p['id']}/tutor", json={"mode": "critique", "tone": "gentle"})
    assert r.status_code == 503


def test_tutor_critique_and_edit(client, store, monkeypatch):
    body = "The door was open. Nobody had opened it."
    ex = craft.EXERCISES_BY_ID["dread-wrong-detail"]
    p = client.post("/api/pieces", json={"kind": "exercise", "exercise_id": ex["id"], "body": body}).json()

    def fake(**kw):
        assert kw["task"]["criterion"] == ex["criterion"]
        if kw["mode"] == "critique":
            return ({"rating": "nailed", "strengths": [{"quote": "Nobody had opened it", "note": "chill"}],
                     "issues": [], "next_step": "More."},
                    {"model": "m", "input_tokens": 10, "output_tokens": 5, "cache_read_input_tokens": 0,
                     "cache_creation_input_tokens": 0, "cost_usd": 0.01})
        return ({"rating": "partly", "edited_body": "The door stood open. Nobody had opened it.",
                 "changes": [], "summary": "s"},
                {"model": "m", "input_tokens": 10, "output_tokens": 5, "cache_read_input_tokens": 0,
                 "cache_creation_input_tokens": 0, "cost_usd": 0.02})

    monkeypatch.setattr(ai, "tutor", fake)
    c = client.post(f"/api/pieces/{p['id']}/tutor", json={"mode": "critique", "tone": "brutal"}).json()
    assert c["rating"] == "nailed"
    assert store.get("skills", "dread")["evidence"][-1]["source"] == "tutor"
    assert client.get("/api/settings").json()["tutor_tone"] == "brutal"

    e = client.post(f"/api/pieces/{p['id']}/tutor", json={"mode": "edit", "tone": "workshop"}).json()
    assert ["-", "was"] in e["diff"] and ["+", "stood"] in e["diff"]
    a = client.post(f"/api/feedback/{e['id']}/accept").json()
    assert a["piece"]["body"].startswith("The door stood")
    full = client.get(f"/api/pieces/{p['id']}").json()
    assert [v["source"] for v in full["versions"]] == ["me", "tutor_edit"]
    assert full["versions"][0]["body"] == body  # original kept
    assert client.post(f"/api/feedback/{e['id']}/accept").status_code == 409
    assert client.get("/api/settings").json()["usage"]["cost_usd"] == pytest.approx(0.03)


def test_tutor_word_limit_and_spend_cap(client, store, monkeypatch):
    p = client.post("/api/pieces", json={"kind": "free", "body": "word " * 3001}).json()
    assert client.post(f"/api/pieces/{p['id']}/tutor", json={"mode": "critique", "tone": "gentle"}).status_code == 422
    store.set("usage", TODAY[:7], {"cost_usd": 10.0, "calls": 1})
    p2 = client.post("/api/pieces", json={"kind": "free", "body": "short"}).json()
    assert client.post(f"/api/pieces/{p2['id']}/tutor", json={"mode": "critique", "tone": "gentle"}).status_code == 429


def test_challenge_days_ticks_and_reset(client):
    c = client.get("/api/challenge").json()
    assert c["attempt"]["start"] == "2026-12-07" and c["day_number"] == 9 and c["status"] == "broken"
    days = {d["date"]: d for d in c["days"]}
    assert days["2026-12-07"]["status"] == "missed" and days[TODAY]["status"] == "today"
    assert days["2026-12-20"]["status"] == "future" and len(c["days"]) == 77

    # Logged minutes count automatically; reading is ticked by hand.
    client.post("/api/sessions/manual", json={"minutes": 20})
    c = client.patch(f"/api/challenge/days/{TODAY}", json={"read": True}).json()
    today_ = next(d for d in c["days"] if d["date"] == TODAY)
    assert today_["status"] == "done" and today_["rules"]["write"]["auto"] and today_["rules"]["read"]["manual"]
    assert client.patch("/api/challenge/days/2026-12-20", json={"read": True}).status_code == 422

    # Restart today: earlier days stay on the calendar under attempt 1.
    assert client.post("/api/challenge/reset", json={"start": "2026-12-01"}).status_code == 422
    c = client.post("/api/challenge/reset", json={"start": TODAY}).json()
    assert c["attempt"] == {"number": 2, "start": TODAY, "end": "2027-03-01"}
    assert c["status"] == "active" and c["day_number"] == 1 and c["streak"] == 1 and c["misses"] == []
    first = next(d for d in c["days"] if d["date"] == "2026-12-07")
    assert first["attempt"] == 1 and first["status"] == "missed"

    # Changing the start date in settings starts over from it.
    client.patch("/api/settings", json={"challenge_start": "2026-12-15"})
    c = client.get("/api/challenge").json()
    assert c["attempt"]["number"] == 1 and c["attempt"]["start"] == "2026-12-15"


def test_streaks_skip_rest_day(client, store):
    # Fri 11, Sat 12, (Sun 13 rest, nothing), Mon 14, today Tue 15 not yet.
    for d in ("2026-12-11", "2026-12-12", "2026-12-14"):
        client.post("/api/sessions/manual", json={"minutes": 20, "date": d})
    s = client.get("/api/stats").json()
    assert s["streaks"]["write"] == {"current": 3, "best": 3}
    assert s["minutes"] == 20  # this week starts Monday the 14th


def test_delete_piece_keeps_minutes(client):
    p = client.post("/api/pieces", json={"kind": "free"}).json()
    client.post("/api/sessions/manual", json={"minutes": 20, "piece_id": p["id"]})
    client.delete(f"/api/pieces/{p['id']}")
    assert client.get(f"/api/pieces/{p['id']}").status_code == 404
    assert client.get("/api/days", params={"start": TODAY, "end": TODAY}).json()["days"][0]["write_minutes"] == 20


def test_export_and_delete_all(client):
    client.post("/api/pieces", json={"kind": "free", "title": "Night shift", "body": "It hums."})
    r = client.get("/api/export")
    assert r.headers["content-type"] == "application/zip"
    import io, zipfile
    names = zipfile.ZipFile(io.BytesIO(r.content)).namelist()
    assert "inkwell.json" in names and any(n.endswith("night-shift-" + n.split("-")[-1]) for n in names)
    assert client.post("/api/delete-all", json={"confirm": "nope"}).status_code == 422
    assert client.post("/api/delete-all", json={"confirm": "DELETE"}).json()["deleted"] >= 1
    assert client.get("/api/pieces").json()["pieces"] == []


def test_extra_fields_rejected(client):
    assert client.post("/api/pieces", json={"kind": "free", "hack": 1}).status_code == 422


def test_undo_logged_writing(client):
    client.post("/api/sessions/manual", json={"minutes": 20})
    client.post("/api/sessions/manual", json={"minutes": 5})
    r = client.delete("/api/sessions/manual/last").json()
    assert r["removed_minutes"] == 5 and r["day"]["write_minutes"] == 20 and r["day"]["write_done"]
    r = client.delete("/api/sessions/manual/last").json()
    assert r["day"]["write_minutes"] == 0 and not r["day"]["write_done"]
    assert client.delete("/api/sessions/manual/last").status_code == 404
