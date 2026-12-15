"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BookCover, ErrorText, Loading, ProgressBar, Section } from "@/components/Bits";
import { ReadSheet } from "@/components/ReadSheet";
import { Sheet } from "@/components/Sheet";
import { RequireAuth } from "@/lib/auth";
import { post, refreshAll, useApi } from "@/lib/api";
import { longDate, plural } from "@/lib/format";
import type { Today } from "@/lib/types";

type ChallengeBrief = { name: string; status: string; day_number: number; length: number; streak: number; days_done: number; attempt: { number: number } };

const REFRESH = ["/api/today", "/api/days", "/api/stats", "/api/challenge"];

function Check({ done }: { done: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex h-6 w-6 items-center justify-center rounded-full transition ${done ? "bg-good text-white" : "border-[1.5px] border-[var(--gridline)] bg-surface2"}`}
    >
      {done && (
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.5 6.2 5 8.5l4.5-5" />
        </svg>
      )}
    </span>
  );
}

function GoalTile({
  title, value, goal, unit, color, done, onClick,
}: { title: string; value: number; goal: number; unit: string; color: string; done: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className="card flex flex-col gap-3 p-4 text-left transition active:scale-[0.98]">
      <div className="flex w-full items-center justify-between">
        <span className="text-[15px] font-semibold">{title}</span>
        <Check done={done} />
      </div>
      <p className="tabular font-display text-[28px] font-bold leading-none tracking-[-0.02em]">
        {Math.floor(value)}
        <span className="ml-1 text-[15px] font-medium tracking-normal text-muted">/ {goal} {unit}</span>
      </p>
      <ProgressBar value={value} max={goal} color={done ? "var(--good)" : color} />
    </button>
  );
}

function TodayView() {
  const router = useRouter();
  const { data, error, mutate } = useApi<Today>("/api/today");
  const { data: challenge } = useApi<ChallengeBrief>("/api/challenge");
  const [reading, setReading] = useState(false);
  const [logSheet, setLogSheet] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);
  const [showExercise, setShowExercise] = useState(false);

  // App-icon badge: how many daily goals are still open (installed app only).
  useEffect(() => {
    if (!data || !("setAppBadge" in navigator)) return;
    const open = Number(!data.day.write_done) + Number(!data.day.read_done);
    (open ? navigator.setAppBadge(open) : navigator.clearAppBadge()).catch(() => {});
  }, [data]);

  if (error) return <ErrorText error={error} />;
  if (!data) return <Loading />;

  const logWriting = async () => {
    setBusy("log");
    setActionError(null);
    try {
      await post("/api/sessions/manual", { minutes: data.goals.write_minutes });
      if ("vibrate" in navigator) navigator.vibrate?.(10);
      refreshAll(...REFRESH);
    } catch (e) {
      setActionError(e);
    } finally {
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
  const allDone = day.write_done && day.read_done;

  return (
    <div className="space-y-7">
      <header className="flex items-end justify-between gap-3 pt-2">
        <div>
          <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-muted">{longDate(data.date)}</p>
          <h1 className="font-display text-[34px] font-bold leading-tight tracking-[-0.025em]">{allDone ? "All done today" : "Today"}</h1>
        </div>
        <Link href="/settings" aria-label="Settings" className="mb-1 flex h-10 w-10 items-center justify-center rounded-full bg-surface text-ink2 shadow-[var(--shadow)]">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
            <circle cx="16" cy="7" r="2" />
            <circle cx="10" cy="17" r="2" />
          </svg>
        </Link>
      </header>

      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <GoalTile title="Write" value={day.write_minutes} goal={goals.write_minutes} unit="min" color="var(--accent)" done={day.write_done} onClick={() => setLogSheet(true)} />
          <GoalTile
            title="Read"
            value={day.pages}
            goal={goals.pages}
            unit="pages"
            color="var(--read)"
            done={day.read_done}
            onClick={() => (book ? setReading(true) : router.push("/library"))}
          />
        </div>
        {!day.write_done ? (
          <button className="btn-primary h-14 w-full rounded-[18px] text-base" disabled={!!busy} onClick={logWriting}>
            {busy === "log" ? (
              "Logging…"
            ) : (
              <>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 12.5 10 17l9-10" />
                </svg>
                I wrote today
              </>
            )}
          </button>
        ) : (
          <p className="px-1 text-center text-sm text-ink2">
            {plural(Math.round(day.write_minutes), "minute")} of writing logged.{" "}
            <button className="font-semibold text-accent" onClick={() => setLogSheet(true)}>
              Add more
            </button>
          </p>
        )}
        <ErrorText error={actionError} />
      </div>

      {challenge && challenge.status !== "upcoming" && (
        <Link href="/challenge" className="card flex items-center gap-4 p-4 transition active:scale-[0.99]">
          <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
            <svg width="48" height="48" viewBox="0 0 48 48" className="-rotate-90" aria-hidden>
              <circle cx="24" cy="24" r="20" fill="none" stroke="var(--surface-2)" strokeWidth="5" />
              <circle
                cx="24" cy="24" r="20" fill="none" stroke={challenge.status === "broken" ? "var(--bad)" : "var(--accent)"} strokeWidth="5" strokeLinecap="round"
                strokeDasharray={`${(challenge.days_done / challenge.length) * 125.7} 125.7`}
                opacity={challenge.days_done ? 1 : 0}
              />
            </svg>
            <span className="tabular absolute text-xs font-bold">{challenge.days_done}</span>
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{challenge.name}</p>
            <p className="text-sm text-ink2">
              {challenge.status === "broken"
                ? "Missed a day. Tap to restart"
                : challenge.status === "complete"
                  ? "Finished"
                  : `Day ${challenge.day_number} of ${challenge.length}${challenge.streak ? ` · ${challenge.streak} in a row` : ""}`}
            </p>
          </div>
          <svg width="8" height="14" viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="text-muted" aria-hidden>
            <path d="m1 1 6 6-6 6" />
          </svg>
        </Link>
      )}

      <Section
        title={data.rest_day ? "Rest day · free write" : "Today's prompt"}
        action={
          prompt.regenerations_left > 0 && (
            <button className="btn-plain text-[13px]" disabled={!!busy} onClick={regenerate}>
              {busy === "regen" ? "Thinking…" : "Shuffle"}
            </button>
          )
        }
      >
        <article className="card space-y-4">
          {prompt.skill_label && <span className="chip">{prompt.skill_label}</span>}
          <p className="font-serif text-[21px] leading-[1.45] tracking-[-0.005em]">{prompt.text}</p>
          {!data.rest_day && (
            <div className="grid gap-3 border-t border-[var(--gridline)] pt-4 text-sm">
              <div>
                <p className="text-xs font-semibold text-muted">Constraint</p>
                <p className="mt-0.5 text-ink2">{prompt.constraint}</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-muted">Aim for</p>
                <p className="mt-0.5 text-ink2">{prompt.criterion}</p>
              </div>
            </div>
          )}
        </article>
      </Section>

      {exercise && (
        <Section title={`Exercise · ${exercise.minutes} min`}>
          <button className="card w-full space-y-2 text-left" onClick={() => setShowExercise((s) => !s)} aria-expanded={showExercise}>
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-[17px] font-semibold tracking-[-0.01em]">{exercise.title}</h3>
              <span className="chip shrink-0">{exercise.skill_label}</span>
            </div>
            <p className={`text-[15px] leading-relaxed text-ink2 ${showExercise ? "" : "line-clamp-2"}`}>{exercise.instructions}</p>
            {showExercise ? (
              <div className="grid gap-3 border-t border-[var(--gridline)] pt-3 text-sm">
                <div>
                  <p className="text-xs font-semibold text-muted">Constraint</p>
                  <p className="mt-0.5 text-ink2">{exercise.constraint}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-muted">Aim for</p>
                  <p className="mt-0.5 text-ink2">{exercise.criterion}</p>
                </div>
              </div>
            ) : (
              <p className="text-[13px] font-semibold text-accent">Show more</p>
            )}
          </button>
        </Section>
      )}

      <Section title="Reading">
        {book ? (
          <button className="card flex w-full items-center gap-4 text-left transition active:scale-[0.99]" onClick={() => setReading(true)}>
            <BookCover title={book.title} />
            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <p className="truncate font-semibold">{book.title}</p>
                <p className="truncate text-sm text-ink2">
                  {book.author ? `${book.author} · ` : ""}p. {book.current_page}
                  {book.total_pages ? ` of ${book.total_pages}` : ""}
                </p>
              </div>
              {book.total_pages ? <ProgressBar value={book.current_page} max={book.total_pages} color="var(--read)" /> : null}
            </div>
            <span className="chip shrink-0 bg-[color-mix(in_srgb,var(--read)_14%,transparent)] font-semibold text-read">Log</span>
          </button>
        ) : (
          <Link href="/library" className="card flex items-center justify-between font-semibold">
            Add the book you&apos;re reading
            <span className="text-accent">Add</span>
          </Link>
        )}
      </Section>

      {book && <ReadSheet book={book} open={reading} onClose={() => setReading(false)} />}
      <LogSheet open={logSheet} goal={goals.write_minutes} onClose={() => setLogSheet(false)} />
    </div>
  );
}

function LogSheet({ open, goal, onClose }: { open: boolean; goal: number; onClose: () => void }) {
  const [minutes, setMinutes] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const presets = Array.from(new Set([10, goal, 30, 45, 60])).sort((a, b) => a - b);
  const save = async (m: number) => {
    setBusy(true);
    setError(null);
    try {
      await post("/api/sessions/manual", { minutes: m });
      refreshAll(...REFRESH);
      setMinutes("");
      onClose();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Log writing">
      <div className="space-y-5">
        <div className="grid grid-cols-5 gap-2">
          {presets.map((p) => (
            <button key={p} className="btn-ghost h-14 flex-col gap-0 rounded-2xl px-0 py-0" disabled={busy} onClick={() => save(p)}>
              <span className="tabular text-lg font-bold leading-none">{p}</span>
              <span className="text-[11px] font-medium text-muted">min</span>
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            className="input tabular flex-1 text-lg"
            inputMode="numeric"
            placeholder="Other amount"
            value={minutes}
            onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ""))}
          />
          <button className="btn-primary px-6" disabled={busy || !minutes || Number(minutes) <= 0} onClick={() => save(Number(minutes))}>
            Log
          </button>
        </div>
        <ErrorText error={error} />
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
