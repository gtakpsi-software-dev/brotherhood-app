"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { currentSection, isChromelessRush, rushSections } from "@/lib/navigation";
import useRushLive from "./useRushLive";

function Strip({ sections, pathname }) {
  const track = useRef(null);
  const active = currentSection(sections, pathname);

  useEffect(() => {
    const node = track.current;
    const tab = node?.querySelector("[data-active]");
    if (!node || !tab) return;
    node.scrollLeft = tab.offsetLeft - node.offsetLeft - (node.clientWidth - tab.offsetWidth) / 2;
  }, [active?.href]);

  return (
    <nav aria-label="Rush" className="top-site-header sticky z-30 h-[var(--rushnav-h)] border-b border-gold/40 bg-navy-deep text-paper">
      <div ref={track} className="no-scrollbar scroll-fade-x mx-auto flex h-full max-w-7xl items-stretch gap-6 overflow-x-auto px-5 sm:gap-8 sm:px-8">
        {sections.map((s) => {
          const on = s === active;
          return (
            <Link
              key={s.href}
              href={s.href}
              data-active={on || undefined}
              aria-current={on ? "page" : undefined}
              className={`flex shrink-0 items-center border-b-2 pt-0.5 font-display text-xs uppercase tracking-[0.16em] transition-colors sm:text-[0.8rem] ${
                on ? "border-gold-bright text-paper" : "border-transparent text-paper/70 hover:text-paper"
              }`}
            >
              {s.label}
            </Link>
          );
        })}
        <span aria-hidden className="w-1 shrink-0" />
      </div>
    </nav>
  );
}

export default function RushShell({ children }) {
  const pathname = usePathname();
  const live = useRushLive();
  const shown = Boolean(live) && !isChromelessRush(pathname);

  return (
    <>
      {shown && <Strip sections={rushSections(live)} pathname={pathname} />}
      <div className={`flex flex-1 flex-col ${shown ? "rush-shell" : ""}`}>{children}</div>
    </>
  );
}
