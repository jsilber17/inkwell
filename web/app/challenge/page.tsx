"use client";

import { useState } from "react";
import { ErrorText, Loading } from "@/components/Bits";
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
    <section className="card space-y-2">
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
                className="flex w-full items-center gap-3 rounded-xl bg-surface2 px-3 py-2.5 text-left disabled:opacity-70"
                onClick={() => toggle(rule.key)}
                disabled={locked}
                aria-pressed={r.met}
              >
                <span
                  aria-hidden
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold ${
                    r.met ? "border-good bg-good text-white" : "border-hairline"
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
      <div className="mb-2 flex items-center justify-between">
        <button className="btn-ghost px-3 py-1" onClick={() => setMonth(months[idx - 1])} disabled={idx <= 0} aria-label="Previous month">
          ‹
        </button>
        <h2 className="font-semibold">{prettyDate(first, { month: "long", year: "numeric" })}</h2>
        <button className="btn-ghost px-3 py-1" onClick={() => setMonth(months[idx + 1])} disabled={idx >= months.length - 1} aria-label="Next month">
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
              className={`tabular relative flex aspect-square items-center justify-center rounded-lg text-sm ${
                date === selected ? "ring-2 ring-accent" : ""
              } ${date === data.today && !bg ? "font-bold text-accent" : ""} ${!bg && inChallenge ? "bg-surface2" : ""} ${!inChallenge ? "text-muted" : ""}`}
              style={bg ? { background: bg, color: "#fff" } : undefined}
              aria-label={`${prettyDate(date)}${d ? `: ${d.status}` : ""}`}
            >
              {Number(date.slice(8))}
              {restart && <span className="absolute bottom-0.5 text-[9px] leading-none">restart</span>}
            </button>
          );
        })}
      </div>
      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink2">
        <span>
          <span aria-hidden className="text-good">■</span> Both done
        </span>
        <span>
          <span aria-hidden className="text-bad">■</span> Missed
        </span>
        <span>
          <span aria-hidden className="text-muted">■</span> To come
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
    <div className="space-y-4">
      <header>
        <h1 className="font-serif text-3xl font-semibold">{data.name}</h1>
        <p className="text-sm text-ink2">
          {data.status === "upcoming"
            ? `Starts ${prettyDate(data.attempt.start)}`
            : data.status === "complete"
              ? `Finished ${prettyDate(data.attempt.end)}`
              : `Day ${data.day_number} of ${data.length}`}
          {data.attempt.number > 1 ? ` · attempt ${data.attempt.number}` : ""}
          {data.streak > 0 ? ` · ${plural(data.streak, "day")} in a row` : ""}
        </p>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface2">
          <div className="h-full rounded-full bg-accent" style={{ width: `${(data.days_done / data.length) * 100}%` }} />
        </div>
        <p className="mt-1 text-xs text-ink2">
          {data.days_done} of {data.length} days done · ends {prettyDate(data.attempt.end)}
        </p>
      </header>

      {data.status === "broken" && (
        <section className="card space-y-2 text-sm ring-2 ring-bad">
          <h2 className="font-semibold">Missed</h2>
          <ul className="space-y-0.5 text-ink2">
            {data.misses.map((m) => (
              <li key={m.date}>
                {prettyDate(m.date, { weekday: "short", month: "short", day: "numeric" })}: {m.rules.join(", ")}
              </li>
            ))}
          </ul>
          <p className="text-ink2">Restart at day 1, or tap the day on the calendar if you did it but didn&apos;t log it.</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost px-3 py-1.5" onClick={() => reset(data.today)} disabled={busy}>
              Restart today
            </button>
            <button className="btn-ghost px-3 py-1.5" onClick={() => reset(tomorrow)} disabled={busy}>
              Restart tomorrow
            </button>
          </div>
        </section>
      )}
      <ErrorText error={err} />

      <Checklist data={data} day={day} onChange={(c) => mutate(c, { revalidate: false })} />
      <Calendar data={data} selected={day.date} onSelect={setSelected} />

      {data.status !== "broken" && data.status !== "upcoming" && (
        <button className="btn-ghost w-full text-sm" onClick={() => setConfirming(true)}>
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
