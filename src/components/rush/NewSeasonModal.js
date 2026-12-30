"use client";

import { useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import { Input, Label, Select } from "@/components/ui/Field";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";

const nextTerm = () => {
  const now = new Date();
  return now.getMonth() >= 7 ? { term: "Spring", year: now.getFullYear() + 1 } : { term: "Fall", year: now.getFullYear() };
};

function NewSeasonForm({ seasons: all, onCreated, onClose }) {
  const seasons = all.filter((s) => !s.purgedAt);
  const [form, setForm] = useState(() => ({ ...nextTerm(), name: "", copyFrom: seasons[0]?.id || "" }));
  const [naming, setNaming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (changes) => setForm((current) => ({ ...current, ...changes }));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const body = {
      term: form.term,
      year: Number(form.year),
      ...(form.name.trim() && { name: form.name.trim() }),
      ...(form.copyFrom && { copyFrom: form.copyFrom }),
    };
    try {
      const { data } = await rushAPI.createSeason(body);
      onCreated(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't create the season."));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5 p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="new-term">Semester</Label>
          <Select id="new-term" value={form.term} onChange={(e) => set({ term: e.target.value })} disabled={busy}>
            <option value="Spring">Spring</option>
            <option value="Fall">Fall</option>
          </Select>
        </div>
        <div>
          <Label htmlFor="new-year">Year</Label>
          <Input id="new-year" type="number" inputMode="numeric" value={form.year} onChange={(e) => set({ year: e.target.value })} required disabled={busy} />
        </div>
      </div>
      {seasons.length > 0 && (
        <div>
          <Label htmlFor="new-copy" hint="Keeps settings, clears dates">Start from</Label>
          <Select id="new-copy" value={form.copyFrom} onChange={(e) => set({ copyFrom: e.target.value })} disabled={busy}>
            <option value="">Blank season</option>
            {seasons.map((s) => (
              <option key={s.id} value={s.id}>Copy of {s.name}</option>
            ))}
          </Select>
        </div>
      )}
      {naming ? (
        <div>
          <Label htmlFor="new-name">Name</Label>
          <Input id="new-name" value={form.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} placeholder={`${form.term} ${form.year}`} autoFocus disabled={busy} />
        </div>
      ) : (
        <button type="button" onClick={() => setNaming(true)} className="hit min-h-10 text-sm text-ink-soft underline underline-offset-4">Give it a different name</button>
      )}
      <Notice tone="error">{error}</Notice>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button type="submit" disabled={busy}>{busy ? "Creating..." : "Create season"}</Button>
      </div>
    </form>
  );
}

export default function NewSeasonModal({ open, seasons, onCreated, onClose }) {
  return (
    <Modal open={open} onClose={onClose} title="New rush season">
      {open && <NewSeasonForm seasons={seasons} onCreated={onCreated} onClose={onClose} />}
    </Modal>
  );
}
