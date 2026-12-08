"use client";

import { rushAPI } from "@/lib/api";
import initials from "@/lib/initials";
import useLazyPhoto from "./useLazyPhoto";

export default function RusheePhoto({ rushee, className = "h-11 w-11 rounded-full text-sm", eager = false }) {
  const [ref, src] = useLazyPhoto(`rushee:${rushee.id}`, () => rushAPI.rusheePhoto(rushee.id), rushee.hasPhoto, { eager });

  return (
    <span ref={ref} className={`relative flex shrink-0 items-center justify-center overflow-hidden bg-navy font-display tracking-[0.08em] text-gold-light ${className}`}>
      {src ? (
        <img src={src} alt="" className="h-full w-full object-cover object-[50%_30%]" />
      ) : (
        <span aria-hidden="true">{initials(`${rushee.firstName} ${rushee.lastName}`)}</span>
      )}
    </span>
  );
}
