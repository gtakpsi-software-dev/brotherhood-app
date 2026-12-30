"use client";

import { useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import { isoToWall, wallToIso, zoneName } from "@/lib/zonedTime";
import { Input, Label, Textarea } from "@/components/ui/Field";
import Fold from "./Fold";
import SaveBar from "./SaveBar";
import { card, sectionTitle } from "./seasonText";

const NUMBERS = [
  { key: "interviewersPerSlot", label: "Interviewers per PIS", hint: "1 to 4", min: 1, max: 4 },
  { key: "revealLeadMinutes", label: "Questions appear", hint: "Minutes before", min: 0, max: 120 },
  { key: "rescheduleCutoffHours", label: "Last chance to pick a slot", hint: "Hours before a slot", min: 0, max: 168 },
  { key: "flexWindowMinutes", label: "Flex window", hint: "Plus or minus minutes", min: 0, max: 120 },
];

const toBody = (season, form) => ({
  intro: form.intro.trim(),
  locationText: form.locationText.trim(),
  availabilityClosesAt: form.closes ? wallToIso(form.closes, season.timezone) : null,
  ...Object.fromEntries(NUMBERS.map((n) => [n.key, Number(form[n.key])])),
});

export default function PisSettings({ season, onSaved }) {
  const [start] = useState(() => ({ ...season.pis, closes: isoToWall(season.pis.availabilityClosesAt, season.timezone) }));
  const [form, setForm] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (changes) => setForm((current) => ({ ...current, ...changes }));

  const dirty = JSON.stringify(toBody(season, form)) !== JSON.stringify(toBody(season, start));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await rushAPI.savePisSettings(season.id, toBody(season, form));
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
        <p className="mt-1 text-xs text-muted">Shown on the rush site. Saving updates a live season right away.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="pis-location">Location</Label>
          <Input id="pis-location" value={form.locationText} onChange={(e) => set({ locationText: e.target.value })} maxLength={300} disabled={busy} />
        </div>
        <div>
          <Label htmlFor="pis-closes" hint="Blank = until assigned">Rushees pick times until ({zoneName(null, season.timezone)})</Label>
          <Input id="pis-closes" type="datetime-local" value={form.closes} onChange={(e) => set({ closes: e.target.value })} disabled={busy} />
        </div>
      </div>
      <Fold
        title="More options"
        summary={`${form.interviewersPerSlot} ${Number(form.interviewersPerSlot) === 1 ? "interviewer" : "interviewers"} each, questions appear ${form.revealLeadMinutes} minutes before${form.intro ? ", with an intro" : ""}`}
        action="Change"
        disabled={busy}
      >
        <div>
          <Label htmlFor="pis-intro" hint="Optional">Intro for rushees</Label>
          <Textarea id="pis-intro" value={form.intro} onChange={(e) => set({ intro: e.target.value })} maxLength={2000} rows={3} disabled={busy} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {NUMBERS.map((n) => (
            <div key={n.key}>
              <Label htmlFor={`pis-${n.key}`} hint={n.hint}>{n.label}</Label>
              <Input id={`pis-${n.key}`} type="number" inputMode="numeric" min={n.min} max={n.max} value={form[n.key]} onChange={(e) => set({ [n.key]: e.target.value })} required disabled={busy} />
            </div>
          ))}
        </div>
      </Fold>
      <SaveBar label="Save PIS settings" busy={busy} dirty={dirty} error={error} />
    </form>
  );
}
