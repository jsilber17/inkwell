"use client";

import { useEffect, type ReactNode } from "react";

/** Bottom sheet on phones, centered dialog on wide screens. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center md:items-center" role="dialog" aria-modal aria-label={title}>
      <button aria-label="Close" className="animate-fade absolute inset-0 bg-black/35 backdrop-blur-[2px]" onClick={onClose} />
      <div className="animate-sheet relative max-h-[92dvh] w-full overflow-y-auto rounded-t-[28px] bg-surface px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-2 shadow-2xl md:max-w-md md:rounded-[28px] md:pt-5">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-surface2 md:hidden" aria-hidden />
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 className="font-display text-xl font-bold tracking-[-0.02em]">{title}</h2>
          <button className="flex h-8 w-8 items-center justify-center rounded-full bg-surface2 text-ink2" onClick={onClose} aria-label="Close">
            <svg width="14" height="14" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              <path d="M3 3l8 8M11 3l-8 8" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
