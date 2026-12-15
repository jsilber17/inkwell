"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BookCover, ErrorText, Loading, ProgressBar, Section } from "@/components/Bits";
import { HoldButton } from "@/components/HoldButton";
import { ReadSheet } from "@/components/ReadSheet";
import { Sheet } from "@/components/Sheet";
import { RequireAuth } from "@/lib/auth";
import { del, post, refreshAll, useApi } from "@/lib/api";
import type { Today } from "@/lib/types";

type ChallengeBrief = { name: string; status: string; day_number: number; length: number; streak: number; days_done: number; attempt: { number: number } };

const REFRESH = ["/api/today", "/api/days", "/api/stats", "/api/challenge"];

function TodayView() {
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

  if (error && !data) return <ErrorText error={error} />;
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

  const undoWriting = async () => {
    setBusy("undo");
    setActionError(null);
    try {
      await del("/api/sessions/manual/last");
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
  const weekday = new Date(`${data.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "long" });
  const monthDay = new Date(`${data.date}T12:00:00`).toLocaleDateString(undefined, { month: "long", day: "numeric" });

  return (
    <div className="space-y-9">
      <header className="flex items-end justify-between gap-3 border-b border-[var(--gridline)] pb-4 pt-3">
        <div>
          <p className="font-serif text-[15px] italic text-ink2">{monthDay}</p>
          <h1 className="font-display text-[38px] font-medium leading-[1.05] tracking-[-0.02em]">{weekday}</h1>
        </div>
        <Link href="/settings" aria-label="Settings" className="-mr-2 mb-1 flex h-10 w-10 items-center justify-center text-ink2">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
            <circle cx="16" cy="7" r="2" />
            <circle cx="10" cy="17" r="2" />
          </svg>
        </Link>
      </header>

      <section className="flex flex-col items-center gap-4 text-center">
        <HoldButton
          done={day.write_done}
          busy={busy === "log"}
          label={`Hold to log ${goals.write_minutes} minutes of writing`}
          onConfirm={logWriting}
        />
        <div className="space-y-1">
          <p className="font-serif text-[22px]">{day.write_done ? "You wrote today." : "Did you write today?"}</p>
          <p className="text-[15px] text-ink2">
            {day.write_done ? (
              <>
                <span className="tabular">{Math.round(day.write_minutes)}</span> minutes logged ·{" "}
                <button className="font-medium text-accent" onClick={() => setLogSheet(true)}>
                  add more
                </button>{" "}
                ·{" "}
                <button className="font-medium text-accent disabled:opacity-40" disabled={!!busy} onClick={undoWriting}>
                  undo
                </button>
              </>
            ) : (
              <>
                Hold the nib to log {goals.write_minutes} minutes ·{" "}
                <button className="font-medium text-accent" onClick={() => setLogSheet(true)}>
                  other amount
                </button>
              </>
            )}
          </p>
        </div>
        <ErrorText error={actionError} />
      </section>

      <Section title="Reading">
        {book ? (
          <button className="flex w-full items-center gap-4 text-left" onClick={() => setReading(true)}>
            <BookCover title={book.title} />
            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <p className="truncate font-serif text-[19px] leading-snug">{book.title}</p>
                <p className="truncate text-sm text-ink2">{book.author ?? ""}</p>
              </div>
              <ProgressBar value={book.current_page} max={book.total_pages || book.current_page || 1} color="var(--read)" />
              <p className="tabular text-[13px] text-muted">
                {day.pages ? `${day.pages} of ${goals.pages} pages today` : `p. ${book.current_page}${book.total_pages ? ` of ${book.total_pages}` : ""}`}
              </p>
            </div>
            <span className={`shrink-0 text-[15px] font-medium ${day.read_done ? "text-muted" : "text-accent"}`}>{day.read_done ? "Done" : "Log"}</span>
          </button>
        ) : (
          <Link href="/library" className="flex items-center justify-between py-1 text-[15px]">
            <span className="text-ink2">Add the book you&apos;re reading</span>
            <span className="font-medium text-accent">Add</span>
          </Link>
        )}
      </Section>

      <Section
        title={data.rest_day ? "Rest day: write anything" : "Today's prompt"}
        action={
          prompt.regenerations_left > 0 && (
            <button className="text-[15px] font-medium text-accent disabled:opacity-40" disabled={!!busy} onClick={regenerate}>
              {busy === "regen" ? "…" : "Another"}
            </button>
          )
        }
      >
        <article className="space-y-4 border-l-2 border-accent pl-4">
          <p className="font-serif text-[23px] leading-[1.4]">{prompt.text}</p>
          {!data.rest_day && (
            <p className="text-[15px] leading-relaxed text-ink2">
              {prompt.constraint} <span className="text-muted">Aim for this: {prompt.criterion}</span>
            </p>
          )}
          {prompt.skill_label && <p className="chip">{prompt.skill_label}</p>}
        </article>
      </Section>

      {exercise && (
        <Section title={`Exercise, ${exercise.minutes} minutes`}>
          <button className="w-full space-y-2 text-left" onClick={() => setShowExercise((s) => !s)} aria-expanded={showExercise}>
            <h3 className="font-serif text-[19px]">{exercise.title}</h3>
            <p className={`text-[15px] leading-relaxed text-ink2 ${showExercise ? "" : "line-clamp-2"}`}>{exercise.instructions}</p>
            {showExercise ? (
              <p className="text-[15px] leading-relaxed text-ink2">
                {exercise.constraint} <span className="text-muted">Aim for this: {exercise.criterion}</span>
              </p>
            ) : (
              <p className="text-[15px] font-medium text-accent">Read more</p>
            )}
          </button>
        </Section>
      )}

      {challenge && challenge.status !== "upcoming" && (
        <Link href="/challenge" className="flex items-center justify-between gap-4 border-t border-[var(--gridline)] pt-5">
          <div>
            <p className="label">{challenge.name}</p>
            <p className="font-serif text-[19px]">
              {challenge.status === "broken"
                ? "Missed a day. Start again?"
                : challenge.status === "complete"
                  ? "Finished."
                  : `Day ${challenge.day_number} of ${challenge.length}`}
            </p>
          </div>
          <span className="tabular text-[15px] text-ink2">
            {challenge.days_done} done
            <svg width="7" height="12" viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="ml-2 inline text-muted" aria-hidden>
              <path d="m1 1 6 6-6 6" />
            </svg>
          </span>
        </Link>
      )}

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
            <button key={p} className="btn h-14 flex-col gap-0 border border-[var(--border)] px-0 py-0" disabled={busy} onClick={() => save(p)}>
              <span className="tabular font-serif text-xl leading-none">{p}</span>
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
