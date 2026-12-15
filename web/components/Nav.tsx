"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Each tab has an outline icon and a filled one for the active state.
const TABS = [
  {
    href: "/",
    label: "Today",
    icon: <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />,
  },
  {
    href: "/library",
    label: "Books",
    icon: <path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5zm0 15A1.5 1.5 0 0 0 6.5 21H19v-3" />,
  },
  {
    href: "/challenge",
    label: "Challenge",
    icon: <path d="M7 4h10v5a5 5 0 0 1-10 0zm0 2H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 14v4m-4 2.5h8" />,
  },
  {
    href: "/progress",
    label: "Progress",
    icon: <path d="M5 20V12m7 8V5m7 15v-9" />,
  },
];

const HIDDEN = ["/login", "/edit"];

export function Nav() {
  const pathname = usePathname();
  if (HIDDEN.some((p) => pathname.startsWith(p))) return null;
  const active = (href: string) => (href === "/" ? pathname === "/" || pathname.startsWith("/settings") : pathname.startsWith(href));

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--gridline)] bg-page/80 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl backdrop-saturate-150 md:static md:border-0 md:bg-transparent md:pb-0 md:backdrop-blur-none"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-4 md:flex md:max-w-2xl md:gap-1 md:px-5 md:pt-5">
        {TABS.map((t) => {
          const on = active(t.href);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={`flex flex-col items-center gap-1 pb-1.5 pt-2 text-[10.5px] font-medium transition-colors md:flex-row md:gap-2 md:rounded-full md:px-4 md:py-2 md:text-sm ${
                  on ? "text-ink md:bg-surface md:shadow-[var(--shadow)]" : "text-muted"
                }`}
              >
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill={on ? "currentColor" : "none"}
                  fillOpacity={on ? 0.12 : 0}
                  stroke="currentColor"
                  strokeWidth={on ? 2 : 1.7}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  {t.icon}
                </svg>
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
