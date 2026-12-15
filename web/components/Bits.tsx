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
        <div key={i} className="h-24 animate-pulse rounded-[22px] bg-surface2" style={{ animationDelay: `${i * 120}ms` }} />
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
    <div role="radiogroup" aria-label={label} className="flex rounded-xl bg-surface2 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${value === o.value ? "bg-surface text-ink shadow" : "text-muted"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function PageTitle({ children, right, eyebrow }: { children: ReactNode; right?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <header className="mb-5 flex items-end justify-between gap-3 pt-2">
      <div className="min-w-0">
        {eyebrow && <p className="text-[13px] font-semibold uppercase tracking-[0.06em] text-muted">{eyebrow}</p>}
        <h1 className="font-display text-[34px] font-bold leading-tight tracking-[-0.025em]">{children}</h1>
      </div>
      {right}
    </header>
  );
}

/** A titled group: a small heading above its content, iOS settings style. */
export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-baseline justify-between px-1">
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
    <div className="h-1.5 overflow-hidden rounded-full bg-surface2" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemax={max}>
      <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

const COVER_HUES = [200, 160, 25, 280, 340, 45, 120];

/** A small generated book cover: a colored spine with the title, hue picked from the title. */
export function BookCover({ title, size = "md" }: { title: string; size?: "md" | "lg" }) {
  const hue = COVER_HUES[[...title].reduce((a, c) => a + c.charCodeAt(0), 0) % COVER_HUES.length];
  const dims = size === "lg" ? "h-20 w-14" : "h-16 w-12";
  return (
    <div
      aria-hidden
      className={`${dims} flex shrink-0 items-end rounded-[6px] p-1.5 shadow-[inset_3px_0_0_rgba(0,0,0,0.15),0_4px_10px_-4px_rgba(0,0,0,0.35)]`}
      style={{ background: `linear-gradient(150deg, hsl(${hue} 45% 45%), hsl(${hue} 50% 28%))` }}
    >
      <span className="line-clamp-3 text-[7px] font-bold uppercase leading-tight tracking-wide text-white/90">{title}</span>
    </div>
  );
}
