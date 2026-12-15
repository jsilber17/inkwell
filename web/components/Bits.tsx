import type { ReactNode } from "react";
import { RATING_LABEL } from "@/lib/format";

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  return <p className="text-sm text-bad">{(error as Error).message || String(error)}</p>;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="space-y-3 py-2" aria-label={label} role="status">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-20 animate-pulse rounded-lg bg-surface2" style={{ animationDelay: `${i * 120}ms` }} />
      ))}
    </div>
  );
}

export function RatingBadge({ rating }: { rating: string | null | undefined }) {
  if (!rating) return null;
  const cls = rating === "nailed" ? "text-good" : rating === "missed" ? "text-bad" : "text-ink2";
  return <span className={`chip font-semibold ${cls}`}>{RATING_LABEL[rating]}</span>;
}

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-lg bg-surface2 p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-md px-3 py-1.5 text-[13px] font-semibold transition ${value === o.value ? "bg-surface text-ink shadow-sm" : "text-muted"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function PageTitle({ children, right, eyebrow }: { children: ReactNode; right?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <header className="mb-6 flex items-end justify-between gap-3 border-b border-[var(--gridline)] pb-4 pt-3">
      <div className="min-w-0">
        {eyebrow && <p className="font-serif text-[15px] italic text-ink2">{eyebrow}</p>}
        <h1 className="font-display text-[38px] font-medium leading-[1.05] tracking-[-0.02em]">{children}</h1>
      </div>
      {right}
    </header>
  );
}

/** A titled group: an italic serif heading over a hairline, like a section in a printed journal. */
export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-baseline justify-between">
        <h2 className="label">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function ProgressBar({ value, max, color = "var(--accent)" }: { value: number; max: number; color?: string }) {
  const pct = Math.max(0, Math.min(100, max > 0 ? (100 * value) / max : 0));
  return (
    <div className="h-[3px] overflow-hidden bg-[var(--gridline)]" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemax={max}>
      <div className="h-full transition-[width] duration-500 ease-out" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

// Cloth-binding colors: muted, like a shelf of old hardbacks.
const CLOTH = ["#2f4a3a", "#6b2d2a", "#24395e", "#5a4a2a", "#3d3a4f", "#4f2f3f", "#2e4f55"];

/** A small generated hardback: cloth color picked from the title, title set in serif. */
export function BookCover({ title, size = "md" }: { title: string; size?: "md" | "lg" }) {
  const cloth = CLOTH[[...title].reduce((a, c) => a + c.charCodeAt(0), 0) % CLOTH.length];
  const dims = size === "lg" ? "h-[84px] w-[58px]" : "h-[66px] w-[46px]";
  return (
    <div
      aria-hidden
      className={`${dims} relative flex shrink-0 flex-col justify-between overflow-hidden rounded-[2px] px-1.5 py-2 shadow-[inset_4px_0_0_rgba(0,0,0,0.18),0_1px_2px_rgba(0,0,0,0.25)]`}
      style={{ background: cloth }}
    >
      <span className="h-px w-full bg-[#d9c48f]/60" />
      <span className="line-clamp-3 text-center font-serif text-[8px] leading-tight text-[#efe3c2]">{title}</span>
      <span className="h-px w-full bg-[#d9c48f]/60" />
    </div>
  );
}
