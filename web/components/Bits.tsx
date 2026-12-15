import type { ReactNode } from "react";
import { RATING_LABEL } from "@/lib/format";

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  return <p className="text-sm text-bad">{(error as Error).message || String(error)}</p>;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return <p className="py-10 text-center text-muted">{label}</p>;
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

export function PageTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h1 className="text-2xl font-semibold">{children}</h1>
      {right}
    </div>
  );
}
