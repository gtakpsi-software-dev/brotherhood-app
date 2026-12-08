"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRightIcon, FlagIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { reasonLabel } from "./bidcomText";
import { fullName, nightName } from "./rushFormat";

export default function FlagBanner({ season, className = "" }) {
  const [flags, setFlags] = useState([]);

  useEffect(() => {
    let cancelled = false;
    rushAPI
      .myFlags()
      .then(({ data }) => !cancelled && setFlags(data.data))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!flags.length) return null;
  const count = flags.length;

  return (
    <section role="status" className={`rounded-[24px] border border-gold/50 bg-gold-soft/70 p-4 ${className}`}>
      <div className="flex items-start gap-3">
        <FlagIcon className="mt-0.5 h-5 w-5 shrink-0 text-gold-deep" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold text-ink">
            Bid committee asked you to revise {count} {count === 1 ? "comment" : "comments"}
          </h2>
          <p className="mt-0.5 text-sm text-ink-soft">You can edit these even though comments are closed.</p>
        </div>
      </div>
      <ul className="mt-3 space-y-2">
        {flags.map((flag) => (
          <li key={flag.id}>
            <Link href={`/rush/${flag.rushee.id}#revise-${flag.comment.id}`} className="flex items-center gap-3 rounded-2xl border border-gold/40 bg-paper px-3.5 py-3 active:bg-mist">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink">
                  {fullName(flag.rushee)} <span className="font-normal text-muted">· {nightName(season, flag.comment.nightId)}</span>
                </p>
                <p className="text-sm text-gold-deep">{reasonLabel(flag.reason)}</p>
                {flag.note && <p className="mt-0.5 line-clamp-2 text-sm text-ink-soft">&ldquo;{flag.note}&rdquo;</p>}
              </div>
              <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
