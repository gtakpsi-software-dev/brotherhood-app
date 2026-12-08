"use client";

import { rushAPI } from "@/lib/api";
import initials from "@/lib/initials";
import useLazyPhoto from "./useLazyPhoto";

export default function RushPhoto({ registration, className = "h-11 w-11 text-sm" }) {
  const [ref, src] = useLazyPhoto(`registration:${registration.id}`, () => rushAPI.photo(registration.id), registration.hasPhoto);
  const name = `${registration.firstName} ${registration.lastName}`;

  return (
    <span ref={ref} className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-navy font-display tracking-[0.08em] text-gold-light ${className}`}>
      {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <span aria-hidden="true">{initials(name)}</span>}
    </span>
  );
}
