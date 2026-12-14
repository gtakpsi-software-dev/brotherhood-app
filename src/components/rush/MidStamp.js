"use client";

import { useEffect, useRef, useState } from "react";
import RusheePhoto from "./RusheePhoto";

const SHOW_MS = 1500;
const FRESH_MS = 6000;

const SIZES = {
  phone: {
    photo: "aspect-[4/5] h-[34dvh] max-h-96 w-auto rounded-[28px] text-6xl",
    stamp: "border-[6px] px-5 py-1 text-5xl",
    name: "mt-4 text-2xl",
  },
  screen: {
    photo: "aspect-[4/5] h-[58vh] w-auto rounded-[4vh] text-[14vh]",
    stamp: "border-[0.9vh] px-[2.6vh] py-[0.4vh] text-[10vh]",
    name: "mt-[3vh] text-[6vh]",
  },
};

export default function MidStamp({ lastMid, skew = 0, size = "phone" }) {
  const [shown, setShown] = useState(null);
  const seen = useRef(undefined);
  const timer = useRef(null);
  const current = useRef(lastMid);
  current.current = lastMid;
  const at = lastMid?.at || null;

  useEffect(() => {
    if (!at || at === seen.current) return;
    const first = seen.current === undefined;
    seen.current = at;
    const age = Date.now() + skew - new Date(at).getTime();
    if (age > (first ? SHOW_MS : FRESH_MS)) return;
    setShown(current.current);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setShown(null), SHOW_MS);
  }, [at, skew]);

  useEffect(() => () => clearTimeout(timer.current), []);

  if (!shown) return null;
  const sizes = SIZES[size];
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-navy-deep/70 px-4" role="status" aria-live="polite">
      <div className="flex flex-col items-center text-center">
        <div className="relative">
          <RusheePhoto rushee={shown} eager className={`${sizes.photo} shadow-[0_12px_40px_rgba(0,0,0,0.35)]`} />
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
            <span
              className={`animate-stamp rounded-[0.18em] border-danger bg-paper font-display font-bold uppercase leading-none tracking-[0.14em] text-danger shadow-[0_6px_24px_rgba(0,0,0,0.3)] motion-reduce:animate-none ${sizes.stamp}`}
              style={{ transform: "rotate(-12deg)" }}
            >
              Mid
            </span>
          </span>
        </div>
        <p className={`font-display uppercase tracking-[0.08em] text-paper ${sizes.name}`}>
          <span className="sr-only">Moved to Mid cloud: </span>
          {shown.firstName} {shown.lastName}
        </p>
      </div>
    </div>
  );
}
