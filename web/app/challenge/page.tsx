"use client";

import { useState } from "react";
import { ErrorText, Loading, PageTitle } from "@/components/Bits";
import { Sheet } from "@/components/Sheet";
import { RequireAuth } from "@/lib/auth";
import { patch, post, refreshAll, useApi } from "@/lib/api";
import { addDays, plural, prettyDate } from "@/lib/format";

type RuleKey = "write" | "read";
type Day = {
  date: string;
  status: "done" | "missed" | "today" | "future" | "none";
  rules: Record<RuleKey, { met: boolean; auto: boolean; manual: boolean }>;
  write_minutes: number;
  pages: number;
  attempt: number | null;
  day_number: number | null;
};
type Challenge = {
  name: string;
  length: number;
  today: string;
  rules: { key: RuleKey; label: string }[];
  goals: { write_minutes: number; pages: number };
  attempt: { number: number; start: string; end: string };
  status: "upcoming" | "active" | "broken" | "complete";
  day_number: number;
  streak: number;
  days_done: number;
  misses: { date: string; rules: string[] }[];
  days: Day[];
};

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];
const STATUS_BG: Record<string, string> = { done: "var(--good)", missed: "var(--bad)" };

function Checklist({ data, day, onChange }: { data: Challenge; day: Day; onChange: (c: Challenge) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const editable = day.date <= data.today && day.status !== "none";

  const toggle = async (key: RuleKey) => {
    setBusy(key);
    setError(null);
    try {
      onChange(await patch<Challenge>(`/api/challenge/days/${day.date}`, { [key]: !day.rules[key].manual }));
      refreshAll("/api/days", "/api/today");
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };

  const detail = (key: RuleKey) => {
    const r = day.rules[key];
    const logged =
      key === "write"
        ? `${Math.round(day.write_minutes)} / ${data.goals.write_minutes} min logged`
        : `${day.pages} / ${data.goals.pages} pages logged`;
    return r.manual && !r.auto ? `${logged} · checked by hand` : logged;
  };

  const done = data.rules.filter((r) => day.rules[r.key].met).length;
  return (
    <section className="card space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">
          {day.date === data.today ? "Today" : prettyDate(day.date, { weekday: "short", month: "short", day: "numeric" })}
          {day.day_number ? <span className="font-normal text-ink2"> · day {day.day_number}</span> : null}
        </h2>
        <span className={`tabular text-sm ${done === data.rules.length ? "text-good" : "text-ink2"}`}>
          {done}/{data.rules.length}
        </span>
      </div>
      {!editable && <p className="text-sm text-ink2">{day.status === "none" ? "Not part of an attempt." : "You can check this off on the day."}</p>}
      <ul className="space-y-1.5">
        {data.rules.map((rule) => {
          const r = day.rules[rule.key];
          // Met by logged minutes or pages: nothing to untick here.
          const locked = !editable || busy !== null || (r.auto && !r.manual);
          return (
            <li key={rule.key}>
              <button
                className="flex w-full items-center gap-3 rounded-2xl bg-surface2 px-4 py-3 text-left transition active:scale-[0.99] disabled:active:scale-100"
                onClick={() => toggle(rule.key)}
                disabled={locked}
                aria-pressed={r.met}
              >
                <span
                  aria-hidden
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold ${
                    r.met ? "border-good bg-good text-white" : "border-[var(--gridline)] bg-surface"
                  }`}
                >
                  {r.met ? "✓" : ""}
                </span>
                <span className="min-w-0">
                  <span className="block font-medium">{rule.label}</span>
                  <span className="block text-xs text-ink2">{detail(rule.key)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <ErrorText error={error} />
    </section>
  );
}

function Calendar({ data, selected, onSelect }: { data: Challenge; selected: string; onSelect: (date: string) => void }) {
  const byDate = new Map(data.days.map((d) => [d.date, d]));
  const months = Array.from(new Set(data.days.map((d) => d.date.slice(0, 7))));
  const [month, setMonth] = useState(() => (months.includes(data.today.slice(0, 7)) ? data.today.slice(0, 7) : months[0]));
  const first = `${month}-01`;
  const lead = (new Date(`${first}T12:00:00`).getDay() + 6) % 7; // Monday first
  const daysInMonth = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => addDays(first, i))];
  const idx = months.indexOf(month);

  return (
    <section className="card">
      <div className="mb-4 flex items-center justify-between">
        <button className="flex h-9 w-9 items-center justify-center rounded-full bg-surface2 text-ink2 disabled:opacity-30" onClick={() => setMonth(months[idx - 1])} disabled={idx <= 0} aria-label="Previous month">
          ‹
        </button>
        <h2 className="font-display text-[17px] font-bold">{prettyDate(first, { month: "long", year: "numeric" })}</h2>
        <button className="flex h-9 w-9 items-center justify-center rounded-full bg-surface2 text-ink2 disabled:opacity-30" onClick={() => setMonth(months[idx + 1])} disabled={idx >= months.length - 1} aria-label="Next month">
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted">
        {WEEKDAYS.map((w, i) => (
          <span key={i}>{w}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((date, i) => {
          if (!date) return <span key={`x${i}`} />;
          const d = byDate.get(date);
          const bg = d ? STATUS_BG[d.status] : undefined;
          const inChallenge = d && d.status !== "none";
          const restart = d && d.day_number === 1 && (d.attempt ?? 1) > 1;
          return (
            <button
              key={date}
              onClick={() => d && onSelect(date)}
              disabled={!inChallenge}
              className={`tabular relative mx-auto flex aspect-square w-full max-w-[44px] items-center justify-center rounded-full text-[15px] font-medium transition ${
                date === selected ? "ring-2 ring-ink ring-offset-2 ring-offset-[var(--surface-1)]" : ""
              } ${date === data.today && !bg ? "font-bold text-accent" : ""} ${!bg && inChallenge && date <= data.today ? "bg-surface2" : ""} ${!inChallenge ? "text-muted" : ""}`}
              style={bg ? { background: bg, color: "#fff" } : undefined}
              aria-label={`${prettyDate(date)}${d ? `: ${d.status}` : ""}`}
            >
              {Number(date.slice(8))}
              {restart && <span className="absolute -top-0.5 right-0.5 h-2 w-2 rounded-full bg-accent ring-2 ring-[var(--surface-1)]" title="Restart" />}
            </button>
          );
        })}
      </div>
      <p className="mt-4 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-ink2">
        <span>
          <span aria-hidden className="mr-1 inline-block h-2 w-2 rounded-full bg-good" />Both done
        </span>
        <span>
          <span aria-hidden className="mr-1 inline-block h-2 w-2 rounded-full bg-bad" />Missed
        </span>
        <span>
          <span aria-hidden className="mr-1 inline-block h-2 w-2 rounded-full bg-accent" />Restart
        </span>
      </p>
    </section>
  );
}

function ChallengeView() {
  const { data, error, mutate } = useApi<Challenge>("/api/challenge");
  const [selected, setSelected] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<unknown>(null);

  if (error) return <ErrorText error={error} />;
  if (!data) return <Loading />;

  const date = selected ?? (data.status === "upcoming" ? data.attempt.start : data.today);
  const day = data.days.find((d) => d.date === date) ?? data.days[0];
  const tomorrow = addDays(data.today, 1);

  const reset = async (start: string) => {
    setBusy(true);
    setErr(null);
    try {
      await mutate(await post<Challenge>("/api/challenge/reset", { start }), { revalidate: false });
      setSelected(null);
      setConfirming(false);
    } catch (e) {
      setErr(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageTitle eyebrow={data.attempt.number > 1 ? `Attempt ${data.attempt.number}` : undefined}>{data.name}</PageTitle>

      <section className="card flex items-center gap-5">
        <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
          <svg width="96" height="96" viewBox="0 0 96 96" className="-rotate-90" aria-hidden>
            <circle cx="48" cy="48" r="42" fill="none" stroke="var(--surface-2)" strokeWidth="9" />
            <circle
              cx="48" cy="48" r="42" fill="none" stroke={data.status === "broken" ? "var(--bad)" : "var(--accent)"} strokeWidth="9" strokeLinecap="round"
              strokeDasharray={`${(data.days_done / data.length) * 263.9} 263.9`}
              opacity={data.days_done ? 1 : 0}
              className="transition-[stroke-dasharray] duration-700"
            />
          </svg>
          <div className="absolute text-center">
            <p className="tabular font-display text-2xl font-bold leading-none">{data.days_done}</p>
            <p className="text-[11px] text-muted">of {data.length}</p>
          </div>
        </div>
        <dl className="grid flex-1 grid-cols-2 gap-x-3 gap-y-3">
          <div>
            <dt className="text-xs text-muted">Day</dt>
            <dd className="tabular font-display text-xl font-bold">{data.status === "upcoming" ? "—" : data.day_number}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">In a row</dt>
            <dd className="tabular font-display text-xl font-bold">{data.streak}</dd>
          </div>
          <div className="col-span-2">
            <dt className="text-xs text-muted">{data.status === "upcoming" ? "Starts" : data.status === "complete" ? "Finished" : "Ends"}</dt>
            <dd className="font-semibold">
              {prettyDate(data.status === "upcoming" ? data.attempt.start : data.attempt.end, { weekday: "short", month: "short", day: "numeric" })}
            </dd>
          </div>
        </dl>
      </section>

      {data.status === "broken" && (
        <section className="card space-y-4 bg-[color-mix(in_srgb,var(--bad)_8%,var(--surface-1))]">
          <div className="flex gap-3">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-bad text-sm font-bold text-white" aria-hidden>
              !
            </span>
            <div>
              <h2 className="font-semibold">
                {data.misses.length === 1
                  ? `Missed ${prettyDate(data.misses[0].date, { weekday: "long" })}`
                  : `Missed ${data.misses.length} days since ${prettyDate(data.misses[0].date)}`}
              </h2>
              <p className="mt-0.5 text-sm text-ink2">Start again at day 1, or tap a red day if you did it and just didn&apos;t log it.</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-primary" onClick={() => reset(data.today)} disabled={busy}>
              Restart today
            </button>
            <button className="btn-ghost bg-surface" onClick={() => reset(tomorrow)} disabled={busy}>
              Tomorrow
            </button>
          </div>
        </section>
      )}
      <ErrorText error={err} />

      <Checklist data={data} day={day} onChange={(c) => mutate(c, { revalidate: false })} />
      <Calendar data={data} selected={day.date} onSelect={setSelected} />

      {data.status !== "broken" && data.status !== "upcoming" && (
        <button className="btn-plain mx-auto block text-sm text-muted" onClick={() => setConfirming(true)}>
          Restart challenge
        </button>
      )}

      <Sheet open={confirming} onClose={() => setConfirming(false)} title="Restart the challenge?">
        <div className="space-y-4">
          <p className="text-ink2">You&apos;ll start again at day 1. Earlier attempts stay on the calendar.</p>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-primary py-3" onClick={() => reset(data.today)} disabled={busy}>
              Restart today
            </button>
            <button className="btn-ghost py-3" onClick={() => reset(tomorrow)} disabled={busy}>
              Tomorrow
            </button>
          </div>
        </div>
      </Sheet>
    </div>
  );
}

export default function Page() {
  return (
    <RequireAuth>
      <ChallengeView />
    </RequireAuth>
  );
}
