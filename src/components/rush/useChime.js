"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const PARTIALS = [
  [880, 1],
  [1318.5, 0.42],
  [1760, 0.18],
];

export default function useChime() {
  const context = useRef(null);
  const [on, setOn] = useState(false);

  const enable = useCallback(() => {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    context.current ||= new Audio();
    if (context.current.state === "suspended") context.current.resume().catch(() => {});
    setOn(true);
  }, []);

  const toggle = useCallback(() => (on ? setOn(false) : enable()), [on, enable]);

  const play = useCallback(() => {
    const audio = context.current;
    if (!on || !audio) return;
    const start = audio.currentTime;
    const envelope = audio.createGain();
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(0.45, start + 0.015);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + 2.4);
    envelope.connect(audio.destination);
    PARTIALS.forEach(([frequency, level]) => {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.type = "sine";
      tone.frequency.value = frequency;
      gain.gain.value = level;
      tone.connect(gain).connect(envelope);
      tone.start(start);
      tone.stop(start + 2.5);
    });
  }, [on]);

  useEffect(
    () => () => {
      if (context.current) context.current.close().catch(() => {});
    },
    []
  );

  return { on, enable, toggle, play };
}

export function useTimerEnd(timer, skew, onEnd) {
  const latest = useRef(onEnd);
  latest.current = onEnd;
  const target = timer?.runningSince ? Math.round((new Date(timer.runningSince).getTime() + timer.remainingMs - skew) / 250) : null;

  useEffect(() => {
    if (target === null) return undefined;
    const wait = target * 250 - Date.now();
    if (wait <= 0) return undefined;
    const alarm = setTimeout(() => latest.current(), wait);
    return () => clearTimeout(alarm);
  }, [target]);
}
