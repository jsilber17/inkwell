"use client";

import { useState } from "react";
import { ErrorText, Loading, PageTitle } from "@/components/Bits";
import { Sheet } from "@/components/Sheet";
import { RequireAuth } from "@/lib/auth";
import { patch, refreshAll, useApi } from "@/lib/api";
import { longDate, prettyDate } from "@/lib/format";

type Cell = { day: number; date: string; read: boolean | null; write: boolean | null; future: boolean };
type Challenge = {
  start: string;
  length: number;
  day_number: number;
  in_progress: boolean;
  complete_days: number;
  today: {
    date: string;
    read: boolean | null;
    write: boolean | null;
    suggest: { write_minutes: number; pages: number; write_done: boolean; read_done: boolean };
  };
  grid: Cell[];
};

function YesNo({ label, value, hint, onSet }: { label: string; value: boolean | null; hint?: string; onSet: (v: boolean) => void }) {
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between">
        <p className="font-semibold">{label}</p>
        {hint && <p className="text-xs text-muted">{hint}</p>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button className={`btn py-3 ${value === true ? "bg-good text-white" : "bg-surface2 text-ink"}`} onClick={() => onSet(true)}>
          Yes
        </button>
        <button className={`btn py-3 ${value === false ? "bg-bad text-white" : "bg-surface2 text-ink"}`} onClick={() => onSet(false)}>
          No
        </button>
      </div>
    </div>
  );
}

function cellClass(c: Cell) {
  if (c.future) return "bg-surface2/50 text-muted";
  if (c.read && c.write) return "bg-good text-white";
  if (c.read === false || c.write === false) return "bg-bad/80 text-white";
  if (c.read || c.write) return "bg-good/40 text-ink";
  return "bg-surface2 text-ink2";
}

function ChallengeView() {
  const { data, error, mutate } = useApi<Challenge>("/api/challenge");
  const [editing, setEditing] = useState<Cell | null>(null);
  const [err, setErr] = useState<unknown>(null);

  const set = async (date: string, field: "read" | "write", value: boolean) => {
    setErr(null);
    try {
      await patch(`/api/challenge/days/${date}`, { [field]: value });
      await mutate();
      refreshAll("/api/days");
      if (editing) setEditing({ ...editing, [field]: value });
    } catch (e) {
      setErr(e);
    }
  };

  if (error) return <ErrorText error={error} />;
  if (!data) return <Loading />;

  const s = data.today.suggest;
  const before = data.day_number < 1;
  const after = data.day_number > data.length;

  return (
    <div className="space-y-5">
      <PageTitle>Challenge</PageTitle>
      <section className="card text-center">
        <p className="font-serif text-4xl font-semibold">
          {before ? "Starts soon" : after ? "Complete" : `Day ${data.day_number} of ${data.length}`}
        </p>
        <p className="mt-1 text-sm text-muted">
          Started {prettyDate(data.start, { month: "long", day: "numeric" })} · {data.complete_days} full days
        </p>
      </section>

      {data.in_progress && (
        <section className="card space-y-4">
          <p className="label">Today</p>
          <YesNo
            label="Wrote today"
            value={data.today.write}
            hint={s.write_minutes ? `You wrote ${Math.round(s.write_minutes)} min in the app` : undefined}
            onSet={(v) => set(data.today.date, "write", v)}
          />
          <YesNo
            label="Read today"
            value={data.today.read}
            hint={s.pages ? `You logged ${s.pages} pages` : undefined}
            onSet={(v) => set(data.today.date, "read", v)}
          />
          <p className="text-xs text-muted">Your tap is what counts. A No marks the day; you decide whether to restart.</p>
        </section>
      )}
      <ErrorText error={err} />

      <section className="card">
        <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-11">
          {data.grid.map((c) => (
            <button
              key={c.day}
              disabled={c.future}
              onClick={() => setEditing(c)}
              className={`tabular flex aspect-square items-center justify-center rounded-md text-xs font-medium ${cellClass(c)} ${c.date === data.today.date ? "ring-2 ring-accent" : ""}`}
              aria-label={`Day ${c.day}, ${c.date}: read ${c.read ?? "unset"}, write ${c.write ?? "unset"}`}
            >
              {c.day}
            </button>
          ))}
        </div>
      </section>

      <Sheet open={!!editing} onClose={() => setEditing(null)} title={editing ? `Day ${editing.day} · ${longDate(editing.date)}` : ""}>
        {editing && (
          <div className="space-y-4">
            <YesNo label="Wrote" value={editing.write} onSet={(v) => set(editing.date, "write", v)} />
            <YesNo label="Read" value={editing.read} onSet={(v) => set(editing.date, "read", v)} />
          </div>
        )}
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
