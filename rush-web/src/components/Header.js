"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { getToken } from "@/lib/api";

export default function Header() {
  const pathname = usePathname();
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => setSignedIn(Boolean(getToken())), [pathname]);

  const action = signedIn
    ? !["/me", "/me/profile"].includes(pathname) && { href: "/me", label: "My rush" }
    : pathname !== "/login" && { href: "/login", label: "Sign in" };

  return (
    <header className="border-b border-gold/40 bg-navy pt-safe text-paper">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-paper focus:px-4 focus:py-2 focus:text-navy">
        Skip to content
      </a>
      <nav className="mx-auto flex h-14 max-w-3xl items-center justify-between px-safe sm:h-16" aria-label="Main">
        <Link href="/" className="-ml-2 flex min-h-11 items-center gap-2 px-2" aria-label="Rush home">
          <span className="font-display text-xl tracking-[0.1em]">ΑΚΨ</span>
          <span className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-light sm:text-sm">Rush</span>
        </Link>
        {action && (
          <Link href={action.href} className="flex min-h-11 items-center px-2 font-display text-sm uppercase tracking-[0.18em] text-paper/85 hover:text-paper">
            {action.label}
          </Link>
        )}
      </nav>
    </header>
  );
}
