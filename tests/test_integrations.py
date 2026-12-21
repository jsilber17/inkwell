import pytest
from fastapi.testclient import TestClient

from api import auth, main
from api.store import MemoryStore

MFP = "mfp-api@mfp-pipeline.iam.gserviceaccount.com"


@pytest.fixture
def store():
    s = MemoryStore()
    s.set("days", "2026-12-14", {"date": "2026-12-14", "write_minutes": 22, "words": 610, "write_done": True, "pages": 12})
    s.set("days", "2026-12-15", {"date": "2026-12-15", "pages": 5, "read_done": False})
    return s


@pytest.fixture
def client(store, monkeypatch):
    main.app.dependency_overrides[main.get_store] = lambda: store
    yield TestClient(main.app)
    main.app.dependency_overrides.clear()


def as_caller(monkeypatch, email, verified=True):
    monkeypatch.setattr(auth, "verify_service_token", lambda t: {"email": email, "email_verified": verified})


def test_feed_returns_only_writing_totals(client, monkeypatch):
    as_caller(monkeypatch, MFP)
    r = client.get("/api/integrations/days", params={"start": "2026-12-01", "end": "2026-12-31"},
                   headers={"Authorization": "Bearer x"})
    assert r.status_code == 200
    assert r.json() == {"days": [{"date": "2026-12-14", "write_minutes": 22, "words": 610, "write_done": True}]}


def test_feed_refuses_other_callers(client, monkeypatch):
    as_caller(monkeypatch, "someone@else.iam.gserviceaccount.com")
    r = client.get("/api/integrations/days", params={"start": "2026-12-01", "end": "2026-12-31"},
                   headers={"Authorization": "Bearer x"})
    assert r.status_code == 403


def test_feed_needs_a_token(client):
    r = client.get("/api/integrations/days", params={"start": "2026-12-01", "end": "2026-12-31"})
    assert r.status_code == 401


def test_service_token_doesnt_open_the_app(client, monkeypatch):
    as_caller(monkeypatch, MFP)
    assert client.get("/api/today", headers={"Authorization": "Bearer x"}).status_code == 401
