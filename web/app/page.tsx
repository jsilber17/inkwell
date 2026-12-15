"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorText, Loading } from "@/components/Bits";
import { ReadSheet } from "@/components/ReadSheet";
import { Ring } from "@/components/Ring";
import { Sheet } from "@/components/Sheet";
import { RequireAuth } from "@/lib/auth";
import { post, refreshAll, useApi } from "@/lib/api";
import { KIND_LABEL, longDate, plural } from "@/lib/format";
import { startWriting } from "@/lib/start";
import type { Today } from "@/lib/types";

function TodayView() {
  const router = useRouter();
  const { data, error, mutate } = useApi<Today>("/api/today");
  const [reading, setReading] = useState(false);
  const [paper, setPaper] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [showInstructions, setShowInstructions] = useState(false);

  // App-icon badge: how many daily goals are still open (installed app only).
  useEffect(() => {
    if (!data || !("setAppBadge" in navigator)) return;
    const open = Number(!data.day.write_done) + Number(!data.day.read_done);
    (open ? navigator.setAppBadge(open) : navigator.clearAppBadge()).catch(() => {});
  }, [data]);

  if (error) return <ErrorText error={error} />;
  if (!data) return <Loading />;

  const go = async (key: string, fn: () => Promise<string>) => {
    setBusy(key);
    setActionError(null);
    try {
      router.push(await fn());
    } catch (e) {
      setActionError(e);
      setBusy(null);
    }
  };

  const regenerate = async () => {
    setBusy("regen");
    setActionError(null);
    try {
      await post("/api/prompts/today/regenerate");
      await mutate();
    } catch (e) {
      setActionError(e);
    } finally {
      setBusy(null);
    }
  };

  const { day, goals, prompt, exercise, book } = data;

  return (
    <div className="space-y-5">
      <header className="flex items-start justify-between">
        <div>
          <p className="text-sm text-muted">{longDate(data.date)}</p>
          <h1 className="font-serif text-3xl font-semibold">Today</h1>
        </div>
        <Link href="/settings" aria-label="Settings" className="btn-ghost p-2.5">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" />
          </svg>
        </Link>
      </header>

      <section className="card flex items-center justify-around">
        <Ring value={day.write_minutes} goal={goals.write_minutes} label="Minutes written" unit="minutes" color="var(--accent)" />
        <Ring value={day.pages} goal={goals.pages} label="Pages read" unit="pages" color="var(--read)" />
      </section>

      <ErrorText error={actionError} />

      <section className="card space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="label">{data.rest_day ? "Rest day · free write" : "Today's prompt"}</p>
          {prompt.skill_label && <span className="chip">{prompt.skill_label}</span>}
        </div>
        <p className="font-serif text-xl leading-snug">{prompt.text}</p>
        {!data.rest_day && (
          <dl className="space-y-1 text-sm">
            <div>
              <dt className="inline font-semibold text-ink2">Constraint: </dt>
              <dd className="inline">{prompt.constraint}</dd>
            </div>
            <div>
              <dt className="inline font-semibold text-ink2">Judged on: </dt>
              <dd className="inline">{prompt.criterion}</dd>
            </div>
          </dl>
        )}
        <div className="flex gap-2">
          <button
            className="btn-primary flex-1 py-3 text-base"
            disabled={!!busy}
            onClick={() => go("prompt", () => startWriting({ kind: "prompt", prompt_id: data.date, existing: data.pieces_today }))}
          >
            {busy === "prompt" ? "Opening…" : data.pieces_today.some((p) => p.prompt_id === data.date) ? "Keep writing" : "Start writing"}
          </button>
          {prompt.regenerations_left > 0 && (
            <button className="btn-ghost" disabled={!!busy} onClick={regenerate} title={`${prompt.regenerations_left} left today`}>
              {busy === "regen" ? "…" : "New prompt"}
            </button>
          )}
        </div>
      </section>

      {exercise && (
        <section className="card space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="label">Exercise · {exercise.minutes} min</p>
            <span className="chip">{exercise.skill_label}</span>
          </div>
          <h2 className="text-lg font-semibold">{exercise.title}</h2>
          <p className={showInstructions ? "" : "line-clamp-3"} onClick={() => setShowInstructions((s) => !s)}>
            {exercise.instructions}
          </p>
          <dl className="space-y-1 text-sm">
            <div>
              <dt className="inline font-semibold text-ink2">Constraint: </dt>
              <dd className="inline">{exercise.constraint}</dd>
            </div>
            <div>
              <dt className="inline font-semibold text-ink2">Judged on: </dt>
              <dd className="inline">{exercise.criterion}</dd>
            </div>
          </dl>
          <button
            className="btn-ghost w-full py-3"
            disabled={!!busy}
            onClick={() => go("exercise", () => startWriting({ kind: "exercise", exercise_id: exercise.id, existing: data.pieces_today }))}
          >
            {busy === "exercise" ? "Opening…" : "Start exercise"}
          </button>
        </section>
      )}

      <section className="card space-y-3">
        <p className="label">Reading</p>
        {book ? (
          <>
            <div>
              <p className="font-semibold">{book.title}</p>
              <p className="text-sm text-ink2">
                {book.author ? `${book.author} · ` : ""}page {book.current_page}
                {book.total_pages ? ` of ${book.total_pages}` : ""}
              </p>
            </div>
            {book.total_pages ? (
              <div className="h-1.5 overflow-hidden rounded-full bg-surface2">
                <div className="h-full bg-read" style={{ width: `${Math.min(100, (100 * book.current_page) / book.total_pages)}%` }} />
              </div>
            ) : null}
            <button className="btn-ghost w-full py-3" onClick={() => setReading(true)}>
              Log reading
            </button>
            <ReadSheet book={book} open={reading} onClose={() => setReading(false)} />
          </>
        ) : (
          <Link href="/library" className="btn-ghost w-full">
            Add the book you&apos;re reading
          </Link>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex gap-2">
          <button className="btn-ghost flex-1" disabled={!!busy} onClick={() => go("free", () => startWriting({ kind: "free" }))}>
            Free write
          </button>
          <button className="btn-ghost flex-1" onClick={() => setPaper(true)}>
            Log paper minutes
          </button>
        </div>
        {data.pieces_today.length > 0 && (
          <ul className="card divide-y divide-hairline p-0">
            {data.pieces_today.map((p) => (
              <li key={p.id}>
                <Link href={`/piece?id=${p.id}`} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span className="truncate">{p.title}</span>
                  <span className="shrink-0 text-sm text-muted">
                    {KIND_LABEL[p.kind]} · {plural(p.words, "word")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <PaperSheet open={paper} onClose={() => setPaper(false)} />
    </div>
  );
}

function PaperSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [minutes, setMinutes] = useState("");
  const [error, setError] = useState<unknown>(null);
  const save = async () => {
    try {
      await post("/api/sessions/manual", { minutes: Number(minutes) });
      refreshAll("/api/today", "/api/days", "/api/stats", "/api/challenge");
      setMinutes("");
      onClose();
    } catch (e) {
      setError(e);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Writing on paper">
      <div className="space-y-4">
        <p className="text-ink2">Minutes you wrote away from the app today count toward your goal.</p>
        <input className="input text-center text-2xl" inputMode="numeric" placeholder="Minutes" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ""))} />
        <ErrorText error={error} />
        <button className="btn-primary w-full" disabled={!minutes || Number(minutes) <= 0} onClick={save}>
          Log {minutes || 0} minutes
        </button>
      </div>
    </Sheet>
  );
}

export default function Page() {
  return (
    <RequireAuth>
      <TodayView />
    </RequireAuth>
  );
}
