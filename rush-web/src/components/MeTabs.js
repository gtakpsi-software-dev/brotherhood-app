"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

function HomeIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6">
      <path d="M3.5 10.5 12 4l8.5 6.5" />
      <path d="M5.5 9v10.5h13V9" />
      <path d="M10 19.5v-5h4v5" />
    </svg>
  );
}

function ProfileIcon() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6">
      <circle cx="12" cy="8.5" r="3.75" />
      <path d="M4.75 20c.9-3.6 3.8-5.5 7.25-5.5s6.35 1.9 7.25 5.5" />
    </svg>
  );
}

const TABS = [
  { href: "/me", label: "Home", Icon: HomeIcon },
  { href: "/me/profile", label: "Profile", Icon: ProfileIcon },
];

export function TopTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="My rush" className="mt-8 hidden sm:block">
      <ul className="inline-flex gap-1 rounded-full border border-paper/20 bg-navy-deep/40 p-1">
        {TABS.map(({ href, label }) => {
          const active = pathname === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-10 items-center rounded-full px-6 font-display text-sm uppercase tracking-[0.14em] transition-colors ${
                  active ? "bg-paper text-navy" : "text-paper/75 hover:bg-paper/10 hover:text-paper"
                }`}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function BottomTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="My rush" data-tabbar className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-paper/95 pb-safe backdrop-blur sm:hidden">
      <ul className="mx-auto grid h-16 max-w-md grid-cols-2">
        {TABS.map(({ href, label, Icon }) => {
          const active = pathname === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`relative flex h-full flex-col items-center justify-center gap-1 text-xs font-medium transition-colors ${active ? "text-navy" : "text-muted hover:text-ink"}`}
              >
                {active && <span aria-hidden className="absolute top-0 h-0.5 w-10 rounded-full bg-gold" />}
                <Icon />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
