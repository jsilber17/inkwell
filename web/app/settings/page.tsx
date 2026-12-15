"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ErrorText, Loading, PageTitle, Section } from "@/components/Bits";
import { RequireAuth, useAuth } from "@/lib/auth";
import { downloadFile, patch, post, refreshAll, useApi } from "@/lib/api";
import type { Settings } from "@/lib/types";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-semibold text-ink2">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted">{hint}</span>}
    </label>
  );
}

function SettingsView() {
  const { data, error, mutate } = useApi<Settings>("/api/settings");
  const { signOut } = useAuth();
  const [form, setForm] = useState<Partial<Settings>>({});
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [confirm, setConfirm] = useState("");
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (data) setForm(data);
  }, [data]);

  if (error) return <ErrorText error={error} />;
  if (!data) return <Loading />;

  const save = async () => {
    setErr(null);
    try {
      await patch("/api/settings", {
        write_minutes: Number(form.write_minutes),
        pages: Number(form.pages),
        rest_day: Number(form.rest_day),
        writing_time: form.writing_time,
        challenge_start: form.challenge_start,
        spend_cap_usd: Number(form.spend_cap_usd),
      });
      await mutate();
      refreshAll("/api/today", "/api/challenge", "/api/stats", "/api/days");
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setErr(e);
    }
  };

  const exportAll = async () => {
    setExporting(true);
    try {
      await downloadFile("/api/export", "inkwell-export.zip");
    } catch (e) {
      setErr(e);
    } finally {
      setExporting(false);
    }
  };

  const deleteAll = async () => {
    try {
      await post("/api/delete-all", { confirm });
      setConfirm("");
      refreshAll("/api");
    } catch (e) {
      setErr(e);
    }
  };

  const set = (k: keyof Settings) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="space-y-6">
      <Link href="/" className="-mb-3 inline-flex items-center gap-1 pt-1 text-[15px] font-medium text-accent">
        <svg width="9" height="15" viewBox="0 0 9 15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M7.5 1.5 1.5 7.5l6 6" />
        </svg>
        Today
      </Link>
      <PageTitle>Settings</PageTitle>

      <Section title="Daily goals">
        <div className="card space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Minutes writing">
            <input className="input" inputMode="numeric" value={form.write_minutes ?? ""} onChange={set("write_minutes")} />
          </Field>
          <Field label="Pages reading">
            <input className="input" inputMode="numeric" value={form.pages ?? ""} onChange={set("pages")} />
          </Field>
        </div>
        <Field label="Rest day" hint="Missing your goal on this day doesn't break a streak. Today offers a free write instead of a skill drill.">
          <select className="input" value={form.rest_day ?? 6} onChange={set("rest_day")}>
            <option value={-1}>No rest day</option>
            {DAYS.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </select>
        </Field>
        <Field label="When do you write?" hint="Your plan for each day. Reminders arrive in a later version; for now, an iPhone Shortcut automation that opens the app at this time works well.">
          <input className="input" type="time" value={form.writing_time ?? "20:00"} onChange={set("writing_time")} />
        </Field>
        </div>
      </Section>

      <Section title="Challenge">
        <div className="card space-y-4">
        <Field label="Start date" hint={`${data.challenge_days} days from this date.`}>
          <input className="input" type="date" value={form.challenge_start ?? ""} onChange={set("challenge_start")} />
        </Field>
        </div>
      </Section>

      <Section title="AI">
        <div className="card space-y-4">
        <p className="text-sm">
          This month: <span className="font-semibold">${data.usage.cost_usd.toFixed(2)}</span> across {data.usage.calls} calls.
          {!data.ai_available && " AI isn't configured on the server yet, so prompts come from the built-in bank."}
        </p>
        <Field label="Monthly spend cap (USD)" hint="AI buttons pause until the 1st once this is reached.">
          <input className="input" inputMode="decimal" value={form.spend_cap_usd ?? ""} onChange={set("spend_cap_usd")} />
        </Field>
        </div>
      </Section>

      <ErrorText error={err} />
      <button className="btn-primary h-12 w-full" onClick={save}>
        {saved ? "Saved" : "Save settings"}
      </button>

      <Section title="Your data">
        <div className="card space-y-3">
        <button className="btn-ghost w-full" onClick={exportAll} disabled={exporting}>
          {exporting ? "Preparing…" : "Export everything (JSON and Markdown)"}
        </button>
        <div className="space-y-2 border-t border-[var(--gridline)] pt-4">
          <p className="text-sm text-ink2">Delete all writing, reading, feedback and settings. Type DELETE to confirm.</p>
          <input className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="DELETE" autoCapitalize="characters" />
          <button className="btn w-full bg-bad text-white" disabled={confirm !== "DELETE"} onClick={deleteAll}>
            Delete everything
          </button>
        </div>
        </div>
      </Section>

      <button className="btn-ghost w-full bg-surface text-bad shadow-[var(--shadow)]" onClick={() => signOut()}>
        Sign out
      </button>
    </div>
  );
}

export default function Page() {
  return (
    <RequireAuth>
      <SettingsView />
    </RequireAuth>
  );
}
