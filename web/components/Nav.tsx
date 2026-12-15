"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Today", icon: "M3 12l9-8 9 8M5 10v10h14V10" },
  { href: "/write", label: "Write", icon: "M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" },
  { href: "/library", label: "Library", icon: "M4 4h4v16H4zM10 4h4v16h-4zM16 5l3.5-1 3 15.5-3.5 1z" },
  { href: "/progress", label: "Progress", icon: "M3 17l6-6 4 4 8-8M15 7h6v6" },
  { href: "/challenge", label: "Challenge", icon: "M8 21h8M12 17v4M7 4h10v6a5 5 0 01-10 0zM7 6H4v2a3 3 0 003 3M17 6h3v2a3 3 0 01-3 3" },
];

const HIDDEN = ["/login", "/edit"];

export function Nav() {
  const pathname = usePathname();
  if (HIDDEN.some((p) => pathname.startsWith(p))) return null;
  const active = (href: string) =>
    href === "/" ? pathname === "/" || pathname.startsWith("/settings") : pathname.startsWith(href) || (href === "/write" && pathname.startsWith("/piece"));

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-hairline bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:static md:border-0 md:bg-transparent md:pb-0"
    >
      <ul className="mx-auto flex max-w-3xl justify-around md:justify-start md:gap-2 md:px-4 md:pt-4">
        {TABS.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              aria-current={active(t.href) ? "page" : undefined}
              className={`flex flex-col items-center gap-0.5 px-2 py-2 text-xs font-medium md:flex-row md:gap-2 md:rounded-xl md:text-sm ${
                active(t.href) ? "text-accent md:bg-surface2" : "text-muted"
              }`}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d={t.icon} />
              </svg>
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
