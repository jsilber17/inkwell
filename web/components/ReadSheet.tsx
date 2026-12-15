"use client";

import { useState } from "react";
import { patch, post, refreshAll } from "@/lib/api";
import type { Book, Day } from "@/lib/types";
import { ErrorText } from "./Bits";
import { Sheet } from "./Sheet";

type LogResult = { book: Book; day: Day; can_finish: boolean; log: { pages: number } };

export function ReadSheet({ book, open, onClose }: { book: Book; open: boolean; onClose: () => void }) {
  const [page, setPage] = useState("");
  const [minutes, setMinutes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [result, setResult] = useState<LogResult | null>(null);

  const reset = () => {
    setPage("");
    setMinutes("");
    setError(null);
    setResult(null);
  };
  const close = () => {
    reset();
    onClose();
  };
  const press = (k: string) => {
    setError(null);
    if (k === "back") setPage((p) => p.slice(0, -1));
    else setPage((p) => (p.length < 5 ? (p + k).replace(/^0+/, "") : p));
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await post<LogResult>(`/api/books/${book.id}/logs`, {
        to_page: Number(page),
        ...(minutes ? { minutes: Number(minutes) } : {}),
      });
      setResult(r);
      refreshAll("/api/today", "/api/books", "/api/days", "/api/stats", "/api/challenge");
      if (!r.can_finish) setTimeout(close, 900);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    await patch(`/api/books/${book.id}`, { status: "finished" });
    refreshAll("/api/today", "/api/books");
    close();
  };

  return (
    <Sheet open={open} onClose={close} title={book.title}>
      {result ? (
        <div className="space-y-4 text-center">
          <p className="text-lg">
            +{result.log.pages} pages. Today: <span className="font-semibold">{result.day.pages}</span>
          </p>
          {result.can_finish && (
            <div className="space-y-3">
              <p className="text-ink2">That&apos;s the last page.</p>
              <button className="btn-primary w-full" onClick={finish}>
                Mark finished
              </button>
              <button className="btn-ghost w-full" onClick={close}>
                Not yet
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-center text-sm text-muted">
            Last time: page {book.current_page}
            {book.total_pages ? ` of ${book.total_pages}` : ""}
          </p>
          <p className="text-center text-xl">
            I&apos;m on page{" "}
            <span className="tabular inline-block min-w-[4ch] border-b-2 border-accent text-3xl font-semibold">{page || " "}</span>
          </p>
          <div className="grid grid-cols-3 gap-2">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"].map((k) =>
              k === "" ? (
                <span key="blank" />
              ) : (
                <button key={k} className="btn-ghost py-4 text-xl" onClick={() => press(k)} aria-label={k === "back" ? "Delete" : k}>
                  {k === "back" ? "⌫" : k}
                </button>
              ),
            )}
          </div>
          <label className="flex items-center gap-3 text-sm text-ink2">
            Minutes (optional)
            <input className="input w-24" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ""))} />
          </label>
          <ErrorText error={error} />
          <button className="btn-primary w-full py-3 text-base" disabled={!page || busy} onClick={save}>
            {busy ? "Saving…" : page && Number(page) > book.current_page ? `Log ${Number(page) - book.current_page} pages` : "Log"}
          </button>
        </div>
      )}
    </Sheet>
  );
}
