"use client";

import { useState } from "react";
import { post, refreshAll } from "@/lib/api";
import { prettyDate } from "@/lib/format";
import type { Feedback } from "@/lib/types";
import { ErrorText, RatingBadge } from "./Bits";

export function DiffView({ diff }: { diff: [string, string][] }) {
  return (
    <div className="prose-piece rounded-xl bg-surface2/60 p-3">
      {diff.map(([op, text], i) =>
        op === "=" ? (
          <span key={i}>{text}</span>
        ) : op === "-" ? (
          <del key={i} className="rounded bg-del text-bad decoration-bad">
            {text}
          </del>
        ) : (
          <ins key={i} className="rounded bg-ins text-good no-underline">
            {text}
          </ins>
        ),
      )}
    </div>
  );
}

function QuoteList({ title, items }: { title: string; items: { quote: string; note: string }[] }) {
  if (!items.length) return null;
  return (
    <div className="space-y-2">
      <p className="label">{title}</p>
      <ul className="space-y-3">
        {items.map((s, i) => (
          <li key={i} className="space-y-1">
            <blockquote className="border-l-2 border-accent pl-3 font-serif italic text-ink2">“{s.quote}”</blockquote>
            <p className="text-sm">{s.note}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FeedbackView({ fb, onAccepted }: { fb: Feedback; onAccepted?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [accepted, setAccepted] = useState(fb.accepted);

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      await post(`/api/feedback/${fb.id}/accept`);
      setAccepted(true);
      refreshAll(`/api/pieces/${fb.piece_id}`, "/api/pieces");
      onAccepted?.();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <RatingBadge rating={fb.rating} />
        <span className="capitalize">{fb.mode}</span>·<span className="capitalize">{fb.tone}</span>·
        <span>{prettyDate(fb.created_at.slice(0, 10))}</span>
        {fb.self_rating && fb.self_rating !== fb.rating && (
          <span className="chip">You said: {fb.self_rating}</span>
        )}
      </div>
      {fb.question && <p className="text-sm text-ink2">You asked: {fb.question}</p>}
      {fb.mode === "critique" ? (
        <>
          <QuoteList title="What works" items={fb.strengths ?? []} />
          <QuoteList title="What to fix" items={fb.issues ?? []} />
          {fb.next_step && (
            <div className="rounded-xl bg-surface2 p-3">
              <p className="label mb-1">Try next</p>
              <p>{fb.next_step}</p>
            </div>
          )}
        </>
      ) : (
        <>
          {fb.summary && <p>{fb.summary}</p>}
          {fb.diff && <DiffView diff={fb.diff} />}
          {!!fb.changes?.length && (
            <details className="text-sm">
              <summary className="cursor-pointer font-semibold text-ink2">Why each change ({fb.changes.length})</summary>
              <ul className="mt-2 space-y-2">
                {fb.changes.map((c, i) => (
                  <li key={i}>
                    <span className="bg-del line-through">{c.before}</span> → <span className="bg-ins">{c.after}</span>
                    <p className="text-ink2">{c.why}</p>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {fb.selection ? (
            <p className="text-sm text-muted">This edit covers a selected passage. Copy what you want into the piece.</p>
          ) : accepted ? (
            <p className="text-sm font-semibold text-good">Saved as a new version.</p>
          ) : (
            <button className="btn-primary w-full" onClick={accept} disabled={busy}>
              {busy ? "Saving…" : "Save as new version"}
            </button>
          )}
          <ErrorText error={error} />
        </>
      )}
    </div>
  );
}
