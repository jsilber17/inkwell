export function Ring({ value, goal, label, unit, color }: { value: number; goal: number; label: string; unit: string; color: string }) {
  const pct = Math.min(1, goal > 0 ? value / goal : 0);
  const r = 34;
  const c = 2 * Math.PI * r;
  const done = value >= goal;
  return (
    <div className="flex flex-col items-center gap-1">
      <svg width="88" height="88" viewBox="0 0 88 88" role="img" aria-label={`${label}: ${Math.round(value)} of ${goal} ${unit}`}>
        <circle cx="44" cy="44" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="8" />
        <circle
          cx="44" cy="44" r={r} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round"
          strokeDasharray={`${pct * c} ${c}`} transform="rotate(-90 44 44)"
        />
        <text x="44" y="42" textAnchor="middle" className="tabular fill-[var(--text-primary)] text-[17px] font-semibold">
          {Math.floor(value)}
        </text>
        <text x="44" y="58" textAnchor="middle" className="fill-[var(--text-muted)] text-[10px]">
          {done ? "done" : `of ${goal}`}
        </text>
      </svg>
      <span className="text-xs font-medium text-ink2">{label}</span>
    </div>
  );
}
