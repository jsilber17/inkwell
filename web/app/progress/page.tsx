"use client";

import Link from "next/link";
import { useState } from "react";
import { ErrorText, Loading, PageTitle } from "@/components/Bits";
import { Sheet } from "@/components/Sheet";
import { RequireAuth } from "@/lib/auth";
import { useApi } from "@/lib/api";
import { KIND_LABEL, localDate, longDate, plural, prettyDate } from "@/lib/format";
import type { Day, PieceSummary, Skill } from "@/lib/types";

type Stats = {
  minutes: number;
  words: number;
  pages: number;
  write_days: number;
  read_days: number;
  streaks: { write: { current: number; best: number }; read: { current: number; best: number } };
};
type Detail = { day: Day; pieces: PieceSummary[]; reading: { title: string; pages: number; from_page: number; to_page: number }[] };

const STATUS_STYLE: Record<Skill["status"], string> = {
  unknown: "text-muted",
  weak: "text-bad",
  developing: "text-ink2",
  secure: "text-good",
};

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card p-3">
      <p className="label">{label}</p>
      <p className="tabular mt-1 text-2xl font-semibold">{value}</p>
      {sub && <p className="text-xs text-muted">{sub}</p>}
    </div>
  );
}

function Calendar({ onPick }: { onPick: (d: string) => void }) {
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const start = localDate(month);
  const end = localDate(new Date(month.getFullYear(), month.getMonth() + 1, 0));
  const { data } = useApi<{ days: Day[] }>(`/api/days?start=${start}&end=${end}`);
  const byDate = new Map(data?.days.map((d) => [d.date, d]));
  const offset = (month.getDay() + 6) % 7; // weeks start Monday
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const today = localDate();
  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));

  return (
    <section className="card space-y-3">
      <div className="flex items-center justify-between">
        <button className="btn-ghost px-3 py-1.5" onClick={() => shift(-1)} aria-label="Previous month">
          ←
        </button>
        <p className="font-semibold">{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</p>
        <button className="btn-ghost px-3 py-1.5" onClick={() => shift(1)} aria-label="Next month">
          →
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <span key={i}>{d}</span>
        ))}
        {Array.from({ length: offset }, (_, i) => (
          <span key={`b${i}`} />
        ))}
        {Array.from({ length: count }, (_, i) => {
          const date = localDate(new Date(month.getFullYear(), month.getMonth(), i + 1));
          const d = byDate.get(date);
          const future = date > today;
          return (
            <button
              key={date}
              disabled={future}
              onClick={() => onPick(date)}
              className={`flex aspect-square flex-col items-center justify-center rounded-lg text-sm ${date === today ? "ring-2 ring-accent" : ""} ${future ? "opacity-40" : "hover:bg-surface2"}`}
            >
              <span className="text-ink">{i + 1}</span>
              <span className="mt-0.5 flex gap-1" aria-label={`${d?.write_done ? "wrote" : ""} ${d?.read_done ? "read" : ""}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${d?.write_done ? "bg-accent" : d?.write_minutes ? "bg-accent/40" : "bg-surface2"}`} />
                <span className={`h-1.5 w-1.5 rounded-full ${d?.read_done ? "bg-read" : d?.pages ? "bg-read/40" : "bg-surface2"}`} />
              </span>
            </button>
          );
        })}
      </div>
      <p className="flex justify-center gap-4 text-xs text-muted">
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-accent" /> wrote
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-read" /> read
        </span>
        <span>faded: some, not the goal</span>
      </p>
    </section>
  );
}

function DaySheet({ date, onClose }: { date: string | null; onClose: () => void }) {
  const { data } = useApi<Detail>(date ? `/api/days/${date}/detail` : null);
  return (
    <Sheet open={!!date} onClose={onClose} title={date ? longDate(date) : ""}>
      {!data ? (
        <Loading />
      ) : (
        <div className="space-y-4">
          <p>
            {Math.round(data.day.write_minutes)} minutes written, {plural(data.day.words, "word")}, {plural(data.day.pages, "page")} read.
          </p>
          {data.pieces.length > 0 && (
            <ul className="space-y-1">
              {data.pieces.map((p) => (
                <li key={p.id}>
                  <Link href={`/piece?id=${p.id}`} className="flex justify-between gap-2 rounded-lg bg-surface2 px-3 py-2">
                    <span className="truncate">{p.title}</span>
                    <span className="shrink-0 text-sm text-muted">{KIND_LABEL[p.kind]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {data.reading.map((r, i) => (
            <p key={i} className="text-sm text-ink2">
              {r.title}: pages {r.from_page} to {r.to_page}
            </p>
          ))}
        </div>
      )}
    </Sheet>
  );
}

function ProgressView() {
  const [period, setPeriod] = useState<"week" | "month">("week");
  const { data: stats, error } = useApi<Stats>(`/api/stats?period=${period}`);
  const { data: skills } = useApi<{ skills: Skill[]; agreement: { rated: number; matched: number } }>("/api/skills");
  const [picked, setPicked] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      <PageTitle>Progress</PageTitle>
      <ErrorText error={error} />
      {!stats ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Tile label="Writing streak" value={plural(stats.streaks.write.current, "day")} sub={`best ${stats.streaks.write.best}`} />
            <Tile label="Reading streak" value={plural(stats.streaks.read.current, "day")} sub={`best ${stats.streaks.read.best}`} />
          </div>
          <div className="flex gap-2">
            {(["week", "month"] as const).map((p) => (
              <button key={p} onClick={() => setPeriod(p)} className={`chip px-3 py-1.5 text-sm ${period === p ? "bg-accent text-accent-ink" : ""}`}>
                This {p}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Tile label="Minutes" value={Math.round(stats.minutes).toLocaleString()} sub={`${stats.write_days} goal days`} />
            <Tile label="Words" value={stats.words.toLocaleString()} />
            <Tile label="Pages" value={stats.pages.toLocaleString()} sub={`${stats.read_days} goal days`} />
          </div>
        </>
      )}

      <Calendar onPick={setPicked} />

      <section className="card space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="label">Craft skills</h2>
          {skills && skills.agreement.rated > 0 && (
            <span className="text-xs text-muted">
              You and the tutor agreed {skills.agreement.matched} of {skills.agreement.rated} times
            </span>
          )}
        </div>
        {!skills ? (
          <Loading />
        ) : (
          <ul className="divide-y divide-hairline">
            {skills.skills.map((s) => {
              const tutor = s.evidence.filter((e) => e.source === "tutor").slice(-5);
              return (
                <li key={s.key} className="flex items-center justify-between gap-3 py-2.5">
                  <div>
                    <p className="font-medium">{s.label}</p>
                    <p className="text-xs text-muted">{s.last_practiced ? `practiced ${prettyDate(s.last_practiced)}` : "not practiced yet"}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="flex gap-0.5" aria-label="Last tutor ratings">
                      {tutor.map((e, i) => (
                        <span
                          key={i}
                          title={e.rating}
                          className={`h-2.5 w-2.5 rounded-sm ${e.rating === "nailed" ? "bg-good" : e.rating === "partly" ? "bg-ink2/50" : "bg-bad"}`}
                        />
                      ))}
                    </span>
                    <span className={`w-20 text-right text-sm font-semibold capitalize ${STATUS_STYLE[s.status]}`}>{s.status}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-xs text-muted">
          A skill becomes Secure after 3 &ldquo;nailed&rdquo; tutor ratings in its last 5, from at least 2 kinds of exercise, and Weak after 2
          &ldquo;missed&rdquo; in its last 3. Today&apos;s prompt and exercise favor weak and neglected skills.
        </p>
      </section>

      <DaySheet date={picked} onClose={() => setPicked(null)} />
    </div>
  );
}

export default function Page() {
  return (
    <RequireAuth>
      <ProgressView />
    </RequireAuth>
  );
}
