"use client";

import { useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import Fold from "./Fold";
import { card } from "./seasonText";

const EMPTY = { date: "", startTime: "12:00", endTime: "18:00", lengthMinutes: 30, capacity: 12, fallback: false };

export default function SlotGenerator({ season, zone, count, onGenerated }) {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (changes) => setForm((current) => ({ ...current, ...changes }));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await rushAPI.generateSlots(season.id, {
        ...form,
        lengthMinutes: Number(form.lengthMinutes),
        capacity: Number(form.capacity),
      });
      const { created, skipped, slots } = data.data;
      onGenerated(slots, `Added ${created} slot${created === 1 ? "" : "s"}${skipped ? `, ${skipped} already existed` : ""}.`);
    } catch (err) {
      setError(errorMessage(err, "Couldn't add those slots."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={`${card} space-y-5`}>
      <Fold
        title="Add slots"
        summary={`${count} ${count === 1 ? "slot" : "slots"} so far. Add another day.`}
        help={`Back-to-back slots from start to end, in ${zone}. Rushees can pick them as soon as the season is published.`}
        action="Add a day"
        startOpen={!count}
        disabled={busy}
      >
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <Label htmlFor="gen-date">Date</Label>
          <Input id="gen-date" type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} required disabled={busy} />
        </div>
        <div>
          <Label htmlFor="gen-start">From</Label>
          <Input id="gen-start" type="time" value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} required disabled={busy} />
        </div>
        <div>
          <Label htmlFor="gen-end">To</Label>
          <Input id="gen-end" type="time" value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} required disabled={busy} />
        </div>
        <div>
          <Label htmlFor="gen-length">Minutes each</Label>
          <Input id="gen-length" type="number" inputMode="numeric" min={5} max={240} value={form.lengthMinutes} onChange={(e) => set({ lengthMinutes: e.target.value })} required disabled={busy} />
        </div>
        <div>
          <Label htmlFor="gen-capacity">Rushees per slot</Label>
          <Input id="gen-capacity" type="number" inputMode="numeric" min={1} max={500} value={form.capacity} onChange={(e) => set({ capacity: e.target.value })} required disabled={busy} />
        </div>
      </div>
      <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-mist px-4 py-3 text-sm">
        <input type="checkbox" checked={form.fallback} onChange={(e) => set({ fallback: e.target.checked })} disabled={busy} className="mt-0.5 h-4 w-4 shrink-0 accent-navy" />
        <span>
          <span className="block text-ink">Fallback slots</span>
          <span className="block text-muted">Hidden until a rushee says none of the regular times work.</span>
        </span>
      </label>
      <Notice tone="error">{error}</Notice>
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>{busy ? "Adding..." : "Add slots"}</Button>
      </div>
      </Fold>
    </form>
  );
}
