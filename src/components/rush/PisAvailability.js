"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import { formatTime } from "@/lib/zonedTime";
import Button from "@/components/ui/Button";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";
import { groupByDay } from "./pisText";

const sameSet = (a, b) => a.size === b.size && [...a].every((id) => b.has(id));

function SlotButton({ slot, timezone, on, onToggle }) {
  const past = new Date(slot.startsAt).getTime() < Date.now();
  const disabled = slot.closed || past;
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled && !on}
      onClick={() => onToggle(slot.id)}
      className={`relative flex min-h-14 flex-col items-center justify-center rounded-2xl border px-2 py-2 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-bright ${
        on ? "border-navy bg-navy text-paper" : disabled ? "cursor-not-allowed border-line bg-mist text-muted" : "border-line bg-paper text-ink active:bg-mist hover:border-navy"
      }`}
    >
      {on && <CheckIcon className="absolute right-2 top-2 h-4 w-4 text-gold-light" strokeWidth={2.5} aria-hidden />}
      <span className="text-[15px] font-medium">{formatTime(slot.startsAt, timezone)}</span>
      <span className={`text-[0.7rem] uppercase tracking-[0.12em] ${on ? "text-paper/75" : "text-muted"}`}>
        {slot.closed ? "Closed" : past ? "Passed" : slot.fallback ? "Backup" : `to ${formatTime(slot.endsAt, timezone)}`}
      </span>
    </button>
  );
}

export default function PisAvailability({ timezone }) {
  const [slots, setSlots] = useState(null);
  const [saved, setSaved] = useState(new Set());
  const [picked, setPicked] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    rushAPI
      .pisAvailability()
      .then(({ data }) => {
        const mine = new Set(data.data.slotIds);
        setSlots(data.data.slots);
        setSaved(mine);
        setPicked(new Set(mine));
      })
      .catch((err) => setError(errorMessage(err, "Couldn't load PIS times.")));
  }, []);

  const days = useMemo(() => groupByDay(slots || [], timezone), [slots, timezone]);
  const dirty = !sameSet(saved, picked);

  const toggle = (id) => {
    setNotice("");
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const open = new Set(slots.filter((s) => !s.closed).map((s) => String(s.id)));
      const { data } = await rushAPI.savePisAvailability([...picked].filter((id) => open.has(String(id))));
      const next = new Set(data.data.slotIds);
      setSaved(next);
      setPicked(new Set(next));
      setNotice("Saved. The PIS chair schedules from this.");
    } catch (err) {
      setError(errorMessage(err, "Couldn't save your times."));
    } finally {
      setBusy(false);
    }
  };

  if (!slots) return error ? <Notice tone="error">{error}</Notice> : <Spinner />;
  if (!slots.length) return <p className="rounded-[24px] border border-dashed border-line px-5 py-6 text-center text-sm text-muted">No PIS times yet.</p>;

  return (
    <div className="space-y-5">
      {days.map((day) => (
        <fieldset key={day.key}>
          <legend className="mb-2.5 font-display text-xs uppercase tracking-[0.16em] text-navy">{day.label}</legend>
          <div className="grid grid-cols-2 gap-2.5 min-[480px]:grid-cols-3 sm:grid-cols-4">
            {day.slots.map((slot) => (
              <SlotButton key={slot.id} slot={slot} timezone={timezone} on={picked.has(slot.id)} onToggle={toggle} />
            ))}
          </div>
        </fieldset>
      ))}
      <Notice tone="error">{error}</Notice>
      <Notice tone="success">{notice}</Notice>
      <div className="sticky bottom-3 z-20 flex items-center justify-between gap-3 rounded-full border border-line bg-paper/95 py-2 pl-5 pr-2 shadow-[0_8px_24px_rgba(20,33,61,0.12)] backdrop-blur">
        <p className="text-sm text-ink-soft">
          {picked.size} {picked.size === 1 ? "time" : "times"} picked{dirty ? " · not saved" : ""}
        </p>
        <Button size="sm" onClick={save} disabled={busy || !dirty}>{busy ? "Saving..." : "Save"}</Button>
      </div>
    </div>
  );
}
