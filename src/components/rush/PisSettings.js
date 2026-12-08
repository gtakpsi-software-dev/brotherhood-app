"use client";

import { useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import { isoToWall, wallToIso, zoneName } from "@/lib/zonedTime";
import Button from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import { card, sectionTitle } from "./seasonText";

const NUMBERS = [
  { key: "interviewersPerSlot", label: "Interviewers per PIS", hint: "1 to 4", min: 1, max: 4 },
  { key: "revealLeadMinutes", label: "Reveal bucket questions", hint: "Minutes before", min: 0, max: 120 },
  { key: "rescheduleCutoffHours", label: "Availability cutoff", hint: "Hours before a slot", min: 0, max: 168 },
  { key: "flexWindowMinutes", label: "Flex window", hint: "Plus or minus minutes", min: 0, max: 120 },
];

export default function PisSettings({ season, onSaved }) {
  const [form, setForm] = useState(() => ({ ...season.pis, closes: isoToWall(season.pis.availabilityClosesAt, season.timezone) }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (changes) => setForm((current) => ({ ...current, ...changes }));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const body = {
      intro: form.intro.trim(),
      locationText: form.locationText.trim(),
      availabilityClosesAt: form.closes ? wallToIso(form.closes, season.timezone) : null,
      ...Object.fromEntries(NUMBERS.map((n) => [n.key, Number(form[n.key])])),
    };
    try {
      const { data } = await rushAPI.savePisSettings(season.id, body);
      onSaved(data.data.season, "Saved the PIS settings.");
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the PIS settings."));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={`${card} space-y-5`}>
      <div>
        <h3 className={sectionTitle}>PIS settings</h3>
        <p className="mt-1 text-xs text-muted">Location, intro and the availability close time show on the rush site. Saving updates a live season right away.</p>
      </div>
      <div>
        <Label htmlFor="pis-intro" hint="Optional">Intro for rushees</Label>
        <Textarea id="pis-intro" value={form.intro} onChange={(e) => set({ intro: e.target.value })} maxLength={2000} rows={3} disabled={busy} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="pis-location">Location</Label>
          <Input id="pis-location" value={form.locationText} onChange={(e) => set({ locationText: e.target.value })} maxLength={300} disabled={busy} />
        </div>
        <div>
          <Label htmlFor="pis-closes" hint={`${zoneName(null, season.timezone)} · blank = until assigned`}>Availability closes</Label>
          <Input id="pis-closes" type="datetime-local" value={form.closes} onChange={(e) => set({ closes: e.target.value })} disabled={busy} />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {NUMBERS.map((n) => (
          <div key={n.key}>
            <Label htmlFor={`pis-${n.key}`} hint={n.hint}>{n.label}</Label>
            <Input id={`pis-${n.key}`} type="number" inputMode="numeric" min={n.min} max={n.max} value={form[n.key]} onChange={(e) => set({ [n.key]: e.target.value })} required disabled={busy} />
          </div>
        ))}
      </div>
      <Notice tone="error">{error}</Notice>
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save PIS settings"}</Button>
      </div>
    </form>
  );
}
