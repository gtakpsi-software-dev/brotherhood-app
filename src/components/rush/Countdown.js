"use client";

import { useEffect, useState } from "react";
import { clock, timerLeft } from "./voteText";

const TICK_MS = 250;
const LAST_MINUTE_MS = 60 * 1000;

const TONES = {
  dark: { label: "text-gold-light", digits: "text-paper", done: "text-gold-bright", track: "bg-paper/15", fill: "bg-paper/70", late: "bg-gold-bright" },
  light: { label: "text-muted", digits: "text-navy", done: "text-gold-deep", track: "bg-line", fill: "bg-navy", late: "bg-gold" },
};

export default function Countdown({ timer, skew = 0, tone = "light", label = "Discussion", labelClassName = "", digitsClassName = "", barClassName = "", className = "" }) {
  const [now, setNow] = useState(() => Date.now());
  const running = Boolean(timer.runningSince);

  useEffect(() => {
    setNow(Date.now());
    if (!running) return undefined;
    const tick = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(tick);
  }, [running, timer.runningSince]);

  const colors = TONES[tone];
  const started = running || timer.paused;
  const left = timerLeft(timer, now + skew);
  const done = left <= 0 && started;
  const share = timer.durationMs > 0 ? Math.min(1, left / timer.durationMs) : 0;

  return (
    <div className={`text-center ${className}`}>
      <p className={`uppercase tracking-[0.18em] ${colors.label} ${labelClassName}`}>{timer.paused && !done ? "Paused" : label}</p>
      <p
        className={`font-sans font-medium leading-none tabular-nums ${done ? colors.done : colors.digits} ${timer.paused && !done ? "opacity-60" : ""} ${digitsClassName}`}
        role="timer"
        aria-live="off"
      >
        {done ? "Time" : clock(left)}
      </p>
      <div className={`overflow-hidden rounded-full ${colors.track} ${barClassName}`} aria-hidden="true">
        <div className={`h-full rounded-full transition-[width] duration-300 ease-linear ${started && left <= LAST_MINUTE_MS ? colors.late : colors.fill}`} style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}
