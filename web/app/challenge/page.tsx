"use client";

import { useState } from "react";
import { ErrorText, Loading, PageTitle, ProgressBar, Section } from "@/components/Bits";
import { Sheet } from "@/components/Sheet";
import { RequireAuth } from "@/lib/auth";
import { api, del, patch, post, refreshAll, useApi } from "@/lib/api";
import { addDays, prettyDate } from "@/lib/format";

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

function Checklist({ data, day, onChange }: { data: Challenge; day: Day; onChange: (c: Challenge) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const editable = day.date <= data.today && day.status !== "none";

  const toggle = async (key: RuleKey) => {
    setBusy(key);
    setError(null);
    try {
      const r = day.rules[key];
      if (key === "write" && r.auto && !r.manual) {
        // Met by logged minutes: unticking undoes the last minutes logged that day.
        await del(`/api/sessions/manual/last?date=${day.date}`);
        onChange(await api<Challenge>("/api/challenge"));
      } else {
        onChange(await patch<Challenge>(`/api/challenge/days/${day.date}`, { [key]: !r.manual }));
      }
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
        ? `${Math.round(day.write_minutes)} of ${data.goals.write_minutes} minutes logged`
        : `${day.pages} of ${data.goals.pages} pages logged`;
    if (r.manual && !r.auto) return `${logged}, ticked by hand`;
    if (r.auto && key === "write") return `${logged}. Tap to undo the last log`;
    return logged;
  };

  return (
    <Section
      title={day.date === data.today ? `Today, day ${day.day_number ?? "–"}` : `${prettyDate(day.date, { weekday: "long", month: "short", day: "numeric" })}${day.day_number ? `, day ${day.day_number}` : ""}`}
    >
      {!editable && <p className="text-[15px] text-muted">{day.status === "none" ? "Between attempts." : "You can tick this off on the day."}</p>}
      <ul className="divide-y divide-[var(--gridline)] border-y border-[var(--gridline)]">
        {data.rules.map((rule) => {
          const r = day.rules[rule.key];
          // Pages come from the reading log; remove them there (Books) rather than here.
          const locked = !editable || busy !== null || (rule.key === "read" && r.auto && !r.manual);
          return (
            <li key={rule.key}>
              <button className="flex w-full items-center gap-4 py-3.5 text-left" onClick={() => toggle(rule.key)} disabled={locked} aria-pressed={r.met}>
                <span
                  aria-hidden
                  className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[5px] border-[1.5px] transition ${
                    r.met ? "border-accent bg-accent text-accent-ink" : "border-[var(--text-muted)]"
                  }`}
                >
                  {r.met && (
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M2.5 6.2 5 8.5l4.5-5" />
                    </svg>
                  )}
                </span>
                <span className="min-w-0">
                  <span className={`block font-serif text-[19px] ${r.met ? "text-ink2" : ""}`}>{rule.label}</span>
                  <span className="tabular block text-[13px] text-muted">{detail(rule.key)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <ErrorText error={error} />
    </Section>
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
  const arrow = "flex h-9 w-9 items-center justify-center text-ink2 disabled:opacity-25";

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-serif text-[22px]">{prettyDate(first, { month: "long", year: "numeric" })}</h2>
        <div className="-mr-2 flex">
          <button className={arrow} onClick={() => setMonth(months[idx - 1])} disabled={idx <= 0} aria-label="Previous month">
            <svg width="9" height="15" viewBox="0 0 9 15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M7.5 1.5 1.5 7.5l6 6" />
            </svg>
          </button>
          <button className={arrow} onClick={() => setMonth(months[idx + 1])} disabled={idx >= months.length - 1} aria-label="Next month">
            <svg width="9" height="15" viewBox="0 0 9 15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="m1.5 1.5 6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 border-b border-[var(--gridline)] pb-2 text-center text-[11px] font-medium text-muted">
        {WEEKDAYS.map((w, i) => (
          <span key={i}>{w}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-1.5">
        {cells.map((date, i) => {
          if (!date) return <span key={`x${i}`} />;
          const d = byDate.get(date);
          const inChallenge = !!d && d.status !== "none";
          const restart = d && d.day_number === 1 && (d.attempt ?? 1) > 1;
          const isToday = date === data.today;
          return (
            <button
              key={date}
              onClick={() => d && onSelect(date)}
              disabled={!inChallenge}
              className="flex flex-col items-center gap-1 py-1"
              aria-label={`${prettyDate(date)}${d ? `: ${d.status}` : ""}`}
            >
              <span
                className={`tabular flex h-9 w-9 items-center justify-center rounded-full text-[15px] transition ${
                  d?.status === "done"
                    ? "bg-accent text-accent-ink"
                    : date === selected
                      ? "bg-surface2 text-ink"
                      : !inChallenge
                        ? "text-[var(--gridline)]"
                        : date > data.today
                          ? "text-muted"
                          : "text-ink"
                } ${isToday && d?.status !== "done" ? "font-semibold underline decoration-accent decoration-2 underline-offset-4" : ""} ${
                  date === selected && d?.status === "done" ? "ring-2 ring-accent ring-offset-2 ring-offset-[var(--page)]" : ""
                }`}
              >
                {Number(date.slice(8))}
              </span>
              <span
                className={`h-1 w-1 rounded-full ${d?.status === "missed" ? "bg-bad" : restart ? "bg-accent" : "bg-transparent"}`}
                aria-hidden
              />
            </button>
          );
        })}
      </div>
      <p className="flex flex-wrap justify-center gap-x-5 gap-y-1 pt-1 text-[13px] text-muted">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-accent" />
          Both done
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-bad" />
          Missed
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

  if (error && !data) return <ErrorText error={error} />;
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

  const stats = [
    { label: "Day", value: data.status === "upcoming" ? "–" : String(data.day_number) },
    { label: "Done", value: String(data.days_done) },
    { label: "In a row", value: String(data.streak) },
  ];

  return (
    <div className="space-y-9">
      <div>
        <PageTitle eyebrow={data.attempt.number > 1 ? `Attempt ${data.attempt.number}` : "Write and read, every day"}>{data.name}</PageTitle>
        <dl className="-mt-2 grid grid-cols-3 divide-x divide-[var(--gridline)]">
          {stats.map((s) => (
            <div key={s.label} className="px-1 text-center first:pl-0 last:pr-0">
              <dd className="tabular font-serif text-[34px] leading-none">{s.value}</dd>
              <dt className="mt-1.5 text-[13px] text-muted">{s.label}</dt>
            </div>
          ))}
        </dl>
        <div className="mt-5 space-y-1.5">
          <ProgressBar value={data.days_done} max={data.length} />
          <p className="tabular text-[13px] text-muted">
            {data.status === "upcoming" ? "Starts" : data.status === "complete" ? "Finished" : "Ends"}{" "}
            {prettyDate(data.status === "upcoming" ? data.attempt.start : data.attempt.end, { weekday: "long", month: "long", day: "numeric" })}
          </p>
        </div>
      </div>

      {data.status === "broken" && (
        <section className="space-y-4 border-l-2 border-bad pl-4">
          <div>
            <p className="font-serif text-[21px] leading-snug">
              {data.misses.length === 1
                ? `You missed ${prettyDate(data.misses[0].date, { weekday: "long" })}.`
                : `You've missed ${data.misses.length} days since ${prettyDate(data.misses[0].date, { month: "long", day: "numeric" })}.`}
            </p>
            <p className="mt-1 text-[15px] text-ink2">Start again at day 1, or tap a marked day if you did it and didn&apos;t log it.</p>
          </div>
          <div className="flex gap-2">
            <button className="btn-primary flex-1" onClick={() => reset(data.today)} disabled={busy}>
              Restart today
            </button>
            <button className="btn flex-1 border border-[var(--border)] text-ink" onClick={() => reset(tomorrow)} disabled={busy}>
              Tomorrow
            </button>
          </div>
        </section>
      )}
      <ErrorText error={err} />

      <Checklist data={data} day={day} onChange={(c) => mutate(c, { revalidate: false })} />
      <Calendar data={data} selected={day.date} onSelect={setSelected} />

      {data.status !== "broken" && data.status !== "upcoming" && (
        <button className="mx-auto block text-[15px] text-muted" onClick={() => setConfirming(true)}>
          Restart the challenge
        </button>
      )}

      <Sheet open={confirming} onClose={() => setConfirming(false)} title="Start over?">
        <div className="space-y-5">
          <p className="text-[15px] text-ink2">You&apos;ll begin again at day 1. Earlier attempts stay on the calendar.</p>
          <div className="flex gap-2">
            <button className="btn-primary flex-1" onClick={() => reset(data.today)} disabled={busy}>
              Restart today
            </button>
            <button className="btn flex-1 border border-[var(--border)] text-ink" onClick={() => reset(tomorrow)} disabled={busy}>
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
