"use client";

import { useEffect, useRef, useState } from "react";

const HOLD_MS = 650;
const R = 52;
const C = 2 * Math.PI * R;

/**
 * Press and hold to confirm, like an ink stamp: a ring fills while held and the action
 * runs when it closes. Letting go early cancels, so a stray tap logs nothing. Enter or
 * Space confirms at once for keyboard and VoiceOver users.
 */
export function HoldButton({ done, busy, label, onConfirm }: { done: boolean; busy?: boolean; label: string; onConfirm: () => void }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };
  const start = () => {
    if (done || busy) return;
    setHolding(true);
    navigator.vibrate?.(5);
    timer.current = setTimeout(() => {
      timer.current = null;
      setHolding(false);
      navigator.vibrate?.([8, 40, 14]);
      onConfirm();
    }, HOLD_MS);
  };
  useEffect(() => cancel, []);

  const filled = done || busy;
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={done}
      disabled={done}
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !done && !busy) {
          e.preventDefault();
          onConfirm();
        }
      }}
      className="relative flex h-[120px] w-[120px] touch-none select-none items-center justify-center rounded-full [-webkit-touch-callout:none] disabled:cursor-default"
    >
      <svg width="120" height="120" viewBox="0 0 120 120" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r={R} fill="none" stroke="var(--gridline)" strokeWidth="2" />
        <circle
          cx="60"
          cy="60"
          r={R}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="4"
          strokeDasharray={C}
          strokeDashoffset={holding || filled ? 0 : C}
          style={{ transition: holding ? `stroke-dashoffset ${HOLD_MS}ms linear` : "stroke-dashoffset 200ms ease-out" }}
        />
      </svg>
      <span
        className={`flex h-[92px] w-[92px] items-center justify-center rounded-full transition-all duration-200 ${
          filled ? "scale-100 bg-accent text-accent-ink" : holding ? "scale-95 bg-surface2 text-ink" : "bg-surface text-ink"
        }`}
      >
        {done ? (
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M5 12.5 10 17l9-10" />
          </svg>
        ) : (
          // A nib.
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M12 2.5 6.5 11 12 21.5 17.5 11z" />
            <path d="M12 21.5V13" />
            <circle cx="12" cy="11.5" r="1.4" />
          </svg>
        )}
      </span>
    </button>
  );
}
