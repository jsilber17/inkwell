"use client";

import Link from "next/link";
import { useState } from "react";
import { ErrorText, Loading, PageTitle, Segmented } from "@/components/Bits";
import { Sheet } from "@/components/Sheet";
import { RequireAuth } from "@/lib/auth";
import { useApi } from "@/lib/api";
import { KIND_LABEL, localDate, longDate, plural } from "@/lib/format";
import type { Day, PieceSummary } from "@/lib/types";

type Stats = {
  minutes: number;
  words: number;
  pages: number;
  write_days: number;
  read_days: number;
  streaks: { write: { current: number; best: number }; read: { current: number; best: number } };
};
type Detail = { day: Day; pieces: PieceSummary[]; reading: { title: string; pages: number; from_page: number; to_page: number }[] };

function Tile({ label, value, unit, sub, color }: { label: string; value: string; unit?: string; sub?: string; color?: string }) {
  return (
    <div className="card p-4">
      <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink2">
        {color && <span className="h-2 w-2 rounded-full" style={{ background: color }} aria-hidden />}
        {label}
      </p>
      <p className="tabular mt-2 font-display text-[30px] font-bold leading-none tracking-[-0.02em]">
        {value}
        {unit && <span className="ml-1 text-[15px] font-medium tracking-normal text-muted">{unit}</span>}
      </p>
      {sub && <p className="mt-1.5 text-xs text-muted">{sub}</p>}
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
    <section className="card space-y-4">
      <div className="flex items-center justify-between">
        <button className="flex h-9 w-9 items-center justify-center rounded-full bg-surface2 text-ink2" onClick={() => shift(-1)} aria-label="Previous month">
          ‹
        </button>
        <p className="font-display text-[17px] font-bold">{month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</p>
        <button className="flex h-9 w-9 items-center justify-center rounded-full bg-surface2 text-ink2" onClick={() => shift(1)} aria-label="Next month">
          ›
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
              className={`flex aspect-square flex-col items-center justify-center rounded-full text-[15px] font-medium transition ${date === today ? "bg-primary text-primary-ink" : ""} ${future ? "opacity-35" : "active:bg-surface2"}`}
            >
              <span>{i + 1}</span>
              <span className="mt-0.5 flex gap-1" aria-label={`${d?.write_done ? "wrote" : ""} ${d?.read_done ? "read" : ""}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${d?.write_minutes ? "bg-accent" : "bg-transparent"} ${d?.write_done ? "" : "opacity-40"}`} />
                <span className={`h-1.5 w-1.5 rounded-full ${d?.pages ? "bg-read" : "bg-transparent"} ${d?.read_done ? "" : "opacity-40"}`} />
              </span>
            </button>
          );
        })}
      </div>
      <p className="flex justify-center gap-4 text-xs text-muted">
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-accent" /> Wrote
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-read" /> Read
        </span>
        <span>Faded: some, short of the goal</span>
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
  const [picked, setPicked] = useState<string | null>(null);

  return (
    <div className="space-y-6">
      <PageTitle>Progress</PageTitle>
      <ErrorText error={error} />
      {!stats ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Tile label="Writing streak" color="var(--accent)" value={String(stats.streaks.write.current)} unit={stats.streaks.write.current === 1 ? "day" : "days"} sub={`Best ${stats.streaks.write.best}`} />
            <Tile label="Reading streak" color="var(--read)" value={String(stats.streaks.read.current)} unit={stats.streaks.read.current === 1 ? "day" : "days"} sub={`Best ${stats.streaks.read.best}`} />
          </div>
          <div className="space-y-3">
            <Segmented
              label="Period"
              value={period}
              onChange={setPeriod}
              options={[
                { value: "week", label: "This week" },
                { value: "month", label: "This month" },
              ]}
            />
            <div className="grid grid-cols-2 gap-3">
              <Tile label="Writing" value={Math.round(stats.minutes).toLocaleString()} unit="min" sub={`Goal met ${plural(stats.write_days, "day")}`} />
              <Tile label="Reading" value={stats.pages.toLocaleString()} unit="pages" sub={`Goal met ${plural(stats.read_days, "day")}`} />
            </div>
          </div>
        </>
      )}

      <Calendar onPick={setPicked} />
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
