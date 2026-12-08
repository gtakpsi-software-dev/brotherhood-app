"use client";

import { useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import { dayKey, formatInZone, formatTime } from "@/lib/zonedTime";
import Button from "@/components/ui/Button";
import Notice from "@/components/ui/Notice";
import Tag from "@/components/ui/Tag";
import { sectionTitle } from "./seasonText";

const groupByDay = (slots, timezone) =>
  slots.reduce((days, slot) => {
    const key = dayKey(slot.startsAt, timezone);
    const last = days[days.length - 1];
    if (last?.key === key) return [...days.slice(0, -1), { ...last, slots: [...last.slots, slot] }];
    return [...days, { key, label: formatInZone(slot.startsAt, timezone, { weekday: "long", month: "short", day: "numeric" }), slots: [slot] }];
  }, []);

function SlotRow({ slot, timezone, onChanged, onRemoved }) {
  const [capacity, setCapacity] = useState(String(slot.capacity));
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const capacityChanged = Number(capacity) !== slot.capacity && capacity !== "";

  const run = async (request, fallback) => {
    setBusy(true);
    setError("");
    try {
      await request();
    } catch (err) {
      setError(errorMessage(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  const save = (changes) =>
    run(async () => {
      const { data } = await rushAPI.updateSlot(slot.id, changes);
      setCapacity(String(data.data.capacity));
      onChanged(data.data);
    }, "Couldn't save that slot.");

  const remove = () =>
    run(async () => {
      await rushAPI.removeSlot(slot.id);
      onRemoved(slot.id);
    }, "Couldn't remove that slot.");

  const full = slot.booked >= slot.capacity;

  return (
    <li className={`space-y-2 px-4 py-3 sm:px-5 ${slot.closed ? "bg-mist/60" : ""}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm text-ink">
            {formatTime(slot.startsAt, timezone)} – {formatTime(slot.endsAt, timezone)}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
            <span className={full ? "text-gold-deep" : ""}>{slot.booked} of {slot.capacity} scheduled</span>
            {slot.closed && <Tag>Closed</Tag>}
            {slot.fallback && <Tag tone="gold">Fallback</Tag>}
          </p>
        </div>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (capacityChanged) save({ capacity: Number(capacity) });
          }}
        >
          <label htmlFor={`cap-${slot.id}`} className="sr-only">Capacity</label>
          <input
            id={`cap-${slot.id}`}
            type="number"
            inputMode="numeric"
            min={slot.booked}
            max={500}
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            disabled={busy}
            className="h-11 w-20 rounded-full border border-line bg-paper px-3 text-center text-base text-ink focus:border-navy focus:outline-none sm:h-9 sm:text-sm"
          />
          {capacityChanged && <Button size="sm" type="submit" disabled={busy}>Save</Button>}
        </form>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => save({ closed: !slot.closed })} disabled={busy}>{slot.closed ? "Reopen" : "Close"}</Button>
          <Button size="sm" variant="outline" onClick={() => save({ fallback: !slot.fallback })} disabled={busy}>{slot.fallback ? "Make regular" : "Make fallback"}</Button>
          {slot.booked === 0 &&
            (confirming ? (
              <>
                <Button size="sm" variant="outline" onClick={() => setConfirming(false)} disabled={busy}>Keep</Button>
                <Button size="sm" variant="danger" onClick={remove} disabled={busy}>Delete</Button>
              </>
            ) : (
              <Button size="sm" variant="ghost" className="text-danger hover:bg-danger/5" onClick={() => setConfirming(true)} disabled={busy}>Delete</Button>
            ))}
        </div>
      </div>
      <Notice tone="error">{error}</Notice>
    </li>
  );
}

export default function SlotList({ slots, timezone, onChanged, onRemoved }) {
  if (!slots.length) {
    return <p className="rounded-[24px] border border-dashed border-line px-5 py-6 text-center text-sm text-muted">No PIS slots yet. Add a day of slots above.</p>;
  }
  const regular = slots.filter((s) => !s.fallback && !s.closed);
  const totals = `${regular.reduce((sum, s) => sum + s.booked, 0)} scheduled of ${regular.reduce((sum, s) => sum + s.capacity, 0)} regular seats`;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-1">
        <h3 className={sectionTitle}>Slots</h3>
        <p className="text-xs text-muted">{totals}</p>
      </div>
      {groupByDay(slots, timezone).map((day) => (
        <div key={day.key} className="overflow-hidden rounded-[30px] border border-line bg-paper">
          <p className="border-b border-line bg-mist px-4 py-2.5 text-xs uppercase tracking-[0.12em] text-muted sm:px-5">
            {day.label} · {day.slots.length} slot{day.slots.length === 1 ? "" : "s"}
          </p>
          <ul className="divide-y divide-line">
            {day.slots.map((slot) => (
              <SlotRow key={slot.id} slot={slot} timezone={timezone} onChanged={onChanged} onRemoved={onRemoved} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
