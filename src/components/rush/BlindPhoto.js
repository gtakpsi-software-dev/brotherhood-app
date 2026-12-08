"use client";

import { UserIcon } from "@heroicons/react/24/solid";
import { rushAPI } from "@/lib/api";
import initials from "@/lib/initials";
import useLazyPhoto from "./useLazyPhoto";

export default function BlindPhoto({ rushee, revealed = false, className = "h-12 w-12 rounded-2xl text-sm", eager = false }) {
  const key = `bidcom:${rushee.code}:${revealed ? 1 : 0}`;
  const [ref, src] = useLazyPhoto(key, () => rushAPI.bidcomPhoto(rushee.code, revealed), Boolean(rushee.hasPhoto), { eager });

  return (
    <span ref={ref} className={`relative flex shrink-0 items-center justify-center overflow-hidden bg-navy font-display tracking-[0.08em] text-gold-light ${className}`}>
      {src ? (
        <img src={src} alt="" className="h-full w-full object-cover object-[50%_30%]" />
      ) : rushee.firstName ? (
        <span aria-hidden="true">{initials(`${rushee.firstName} ${rushee.lastName}`)}</span>
      ) : (
        <UserIcon className="h-1/2 w-1/2 text-gold-light/60" aria-hidden />
      )}
    </span>
  );
}
