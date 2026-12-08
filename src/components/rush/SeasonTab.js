"use client";

import { useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import { isoToWall, wallToIso, zoneName } from "@/lib/zonedTime";
import Button from "@/components/ui/Button";
import { Input, Label, Select } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import NightsEditor from "./NightsEditor";
import { TIMEZONES, card, sectionTitle } from "./seasonText";

const initial = (season) => ({
  name: season.name,
  term: season.term,
  year: season.year,
  timezone: season.timezone,
  contactEmail: season.contactEmail,
  opens: isoToWall(season.registrationOpensAt, season.timezone),
  closes: isoToWall(season.registrationClosesAt, season.timezone),
  nights: season.nights.map((n) => ({
    ...n,
    key: n.id,
    startsAt: isoToWall(n.startsAt, season.timezone),
    endsAt: isoToWall(n.endsAt, season.timezone),
  })),
});

const toBody = (form) => ({
  name: form.name.trim(),
  term: form.term,
  year: Number(form.year),
  timezone: form.timezone,
  contactEmail: form.contactEmail.trim(),
  registrationOpensAt: wallToIso(form.opens, form.timezone),
  registrationClosesAt: wallToIso(form.closes, form.timezone),
  nights: form.nights.map((n) => ({
    ...(n.id && { id: n.id }),
    name: n.name.trim(),
    startsAt: wallToIso(n.startsAt, form.timezone),
    endsAt: wallToIso(n.endsAt, form.timezone),
    location: n.location.trim(),
    details: n.details.trim(),
    ...(typeof n.isOpenNight === "boolean" && { isOpenNight: n.isOpenNight }),
  })),
});

function DeleteDraft({ season, onDeleted }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      await rushAPI.removeSeason(season.id);
      onDeleted(`Deleted ${season.name}.`);
    } catch (err) {
      setError(errorMessage(err, "Couldn't delete the season."));
      setBusy(false);
    }
  };

  return (
    <section className={`${card} space-y-3`}>
      <h3 className={sectionTitle}>Delete draft</h3>
      <p className="text-sm text-muted">This draft was never published. Deleting it also removes its PIS slots.</p>
      <Notice tone="error">{error}</Notice>
      {confirming ? (
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setConfirming(false)} disabled={busy}>Keep</Button>
          <Button size="sm" variant="danger" onClick={remove} disabled={busy}>{busy ? "Deleting..." : `Delete ${season.name}`}</Button>
        </div>
      ) : (
        <Button size="sm" variant="ghost" className="text-danger hover:bg-danger/5" onClick={() => setConfirming(true)}>Delete draft</Button>
      )}
    </section>
  );
}

export default function SeasonTab({ season, onSaved, onDeleted }) {
  const [form, setForm] = useState(() => initial(season));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (changes) => setForm((current) => ({ ...current, ...changes }));
  const zone = zoneName(null, form.timezone);
  const timezones = TIMEZONES.includes(form.timezone) ? TIMEZONES : [form.timezone, ...TIMEZONES];

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await rushAPI.updateSeason(season.id, toBody(form));
      onSaved(data.data, "Saved the season.");
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the season."));
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className={`${card} space-y-6`}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="season-name">Name</Label>
            <Input id="season-name" value={form.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} required disabled={busy} />
          </div>
          <div>
            <Label htmlFor="season-term">Semester</Label>
            <Select id="season-term" value={form.term} onChange={(e) => set({ term: e.target.value })} disabled={busy}>
              <option value="Spring">Spring</option>
              <option value="Fall">Fall</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="season-year">Year</Label>
            <Input id="season-year" type="number" inputMode="numeric" value={form.year} onChange={(e) => set({ year: e.target.value })} required disabled={busy} />
          </div>
          <div>
            <Label htmlFor="season-tz" hint="All times below use this">Time zone</Label>
            <Select id="season-tz" value={form.timezone} onChange={(e) => set({ timezone: e.target.value })} disabled={busy}>
              {timezones.map((tz) => (
                <option key={tz} value={tz}>{tz.replace("_", " ")}</option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="season-contact" hint="Shown to rushees">Contact email</Label>
            <Input id="season-contact" type="email" value={form.contactEmail} onChange={(e) => set({ contactEmail: e.target.value })} disabled={busy} />
          </div>
        </div>
        <section className="space-y-4">
          <div>
            <h3 className={sectionTitle}>Registration window</h3>
            <p className="mt-1 text-xs text-muted">Rushees can register and edit their details between these times ({zone}).</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="season-opens">Opens</Label>
              <Input id="season-opens" type="datetime-local" value={form.opens} onChange={(e) => set({ opens: e.target.value })} disabled={busy} />
            </div>
            <div>
              <Label htmlFor="season-closes">Closes</Label>
              <Input id="season-closes" type="datetime-local" value={form.closes} onChange={(e) => set({ closes: e.target.value })} disabled={busy} />
            </div>
          </div>
        </section>
        <NightsEditor nights={form.nights} onChange={(nights) => set({ nights })} zone={zone} disabled={busy} />
        <Notice tone="error">{error}</Notice>
        <div className="flex justify-end">
          <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save season"}</Button>
        </div>
      </form>
      {season.status === "draft" && !season.publishedAt && <DeleteDraft season={season} onDeleted={onDeleted} />}
    </div>
  );
}
