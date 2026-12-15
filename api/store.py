"""Data access: a tiny document store over Firestore, with an in-memory twin for tests.

Collections are addressed by path ("pieces", "pieces/abc/versions"), documents by id.
Only the API's service account touches Firestore; browser access is denied by rules.
"""

from __future__ import annotations

import copy
import datetime
import uuid
from typing import Any, Iterable, Protocol

Where = tuple[str, str, Any]  # (field, op, value); op in ==, >=, <=, >, <


def new_id() -> str:
    return uuid.uuid4().hex[:20]


def _clean(doc: dict) -> dict:
    """Make Firestore values JSON-friendly (timestamps -> ISO strings)."""
    out: dict = {}
    for k, v in doc.items():
        if isinstance(v, datetime.datetime):
            out[k] = v.isoformat()
        elif isinstance(v, dict):
            out[k] = _clean(v)
        elif isinstance(v, list):
            out[k] = [_clean(i) if isinstance(i, dict) else i for i in v]
        else:
            out[k] = v
    return out


class Store(Protocol):
    def get(self, col: str, doc_id: str) -> dict | None: ...
    def set(self, col: str, doc_id: str, data: dict, merge: bool = False) -> None: ...
    def delete(self, col: str, doc_id: str) -> None: ...
    def list(self, col: str, where: Iterable[Where] = (), order_by: str | None = None,
             desc: bool = False, limit: int | None = None) -> list[dict]: ...


_OPS = {
    "==": lambda a, b: a == b,
    ">=": lambda a, b: a is not None and a >= b,
    "<=": lambda a, b: a is not None and a <= b,
    ">": lambda a, b: a is not None and a > b,
    "<": lambda a, b: a is not None and a < b,
}


class MemoryStore:
    def __init__(self) -> None:
        self.data: dict[str, dict[str, dict]] = {}

    def get(self, col, doc_id):
        doc = self.data.get(col, {}).get(doc_id)
        return {**copy.deepcopy(doc), "id": doc_id} if doc is not None else None

    def set(self, col, doc_id, data, merge=False):
        bucket = self.data.setdefault(col, {})
        if merge and doc_id in bucket:
            bucket[doc_id].update(copy.deepcopy(data))
        else:
            bucket[doc_id] = copy.deepcopy(data)
        bucket[doc_id].pop("id", None)

    def delete(self, col, doc_id):
        self.data.get(col, {}).pop(doc_id, None)

    def list(self, col, where=(), order_by=None, desc=False, limit=None):
        docs = [{**copy.deepcopy(d), "id": k} for k, d in self.data.get(col, {}).items()]
        for field, op, value in where:
            docs = [d for d in docs if _OPS[op](d.get(field), value)]
        if order_by:
            docs.sort(key=lambda d: (d.get(order_by) is None, d.get(order_by) or ""), reverse=desc)
        return docs[:limit] if limit else docs


class FirestoreStore:
    def __init__(self, client=None):
        from google.cloud import firestore

        self._fs = firestore
        self.db = client or firestore.Client()

    def _col(self, col: str):
        return self.db.collection(*col.split("/"))

    def get(self, col, doc_id):
        snap = self._col(col).document(doc_id).get()
        return {**_clean(snap.to_dict()), "id": snap.id} if snap.exists else None

    def set(self, col, doc_id, data, merge=False):
        data = {k: v for k, v in data.items() if k != "id"}
        self._col(col).document(doc_id).set(data, merge=merge)

    def delete(self, col, doc_id):
        self._col(col).document(doc_id).delete()

    def list(self, col, where=(), order_by=None, desc=False, limit=None):
        q = self._col(col)
        for field, op, value in where:
            q = q.where(filter=self._fs.FieldFilter(field, op, value))
        if order_by:
            q = q.order_by(order_by, direction=self._fs.Query.DESCENDING if desc else self._fs.Query.ASCENDING)
        if limit:
            q = q.limit(limit)
        return [{**_clean(s.to_dict()), "id": s.id} for s in q.stream()]
