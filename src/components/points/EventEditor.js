"use client";

import { useEffect, useState } from "react";
import { eventsAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import MemberPicker from "@/components/rush/MemberPicker";
import Button from "@/components/ui/Button";
import { Input, Label, Select } from "@/components/ui/Field";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";
import { AUDIENCE_LABEL, fromLocalInput, toLocalInput } from "./pointsText";

const nextHour = () => {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
};

const initialForm = (event) => {
  if (event) {
    return {
      name: event.name,
      categoryId: event.categoryId || "",
      points: String(event.points ?? ""),
      startsAt: toLocalInput(event.startsAt),
      endsAt: toLocalInput(event.endsAt),
      location: event.location,
      audience: event.audience,
      checkInOpensAt: toLocalInput(event.checkInOpensAt),
      checkInClosesAt: toLocalInput(event.checkInClosesAt),
      hosts: event.hosts,
    };
  }
  const start = nextHour();
  return {
    name: "",
    categoryId: "",
    points: "",
    startsAt: toLocalInput(start),
    endsAt: toLocalInput(new Date(start.getTime() + 60 * 60 * 1000)),
    location: "",
    audience: "everyone",
    checkInOpensAt: "",
    checkInClosesAt: "",
    hosts: [],
  };
};

export default function EventEditor({ event, categories, onClose, onSaved }) {
  const [form, setForm] = useState(() => initialForm(event));
  const [people, setPeople] = useState([]);
  const [advanced, setAdvanced] = useState(Boolean(event));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    eventsAPI
      .people()
      .then(({ data }) => setPeople(data.data))
      .catch(() => setPeople([]));
  }, []);

  const set = (field) => (e) => setForm((f) => ({ ...f, [field]: e.target.value }));
  const category = categories.find((c) => c.id === form.categoryId);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const body = {
      name: form.name.trim(),
      categoryId: form.categoryId || null,
      ...(form.points !== "" && { points: Number(form.points) }),
      startsAt: fromLocalInput(form.startsAt),
      endsAt: fromLocalInput(form.endsAt),
      location: form.location.trim(),
      audience: form.audience,
      checkInOpensAt: fromLocalInput(form.checkInOpensAt),
      checkInClosesAt: fromLocalInput(form.checkInClosesAt),
      hosts: form.hosts,
    };
    try {
      const { data } = event ? await eventsAPI.update(event.id, body) : await eventsAPI.create(body);
      onSaved(data.data.id);
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the event."));
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={event ? "Edit event" : "New event"} size="wide">
      <form onSubmit={submit} className="space-y-4 p-5 sm:p-6">
        <Notice tone="error">{error}</Notice>
        <div>
          <Label htmlFor="event-name">Name</Label>
          <Input id="event-name" value={form.name} onChange={set("name")} maxLength={100} required disabled={busy} />
        </div>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div>
            <Label htmlFor="event-category">Category</Label>
            <Select id="event-category" value={form.categoryId} onChange={set("categoryId")} disabled={busy}>
              <option value="">No category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="event-points" hint={category ? `Default ${category.defaultPoints}` : null}>Points</Label>
            <Input
              id="event-points"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={form.points}
              onChange={set("points")}
              placeholder={category ? String(category.defaultPoints) : "0"}
              disabled={busy}
            />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="event-start">Starts</Label>
            <Input id="event-start" type="datetime-local" value={form.startsAt} onChange={set("startsAt")} required disabled={busy} />
          </div>
          <div>
            <Label htmlFor="event-end">Ends</Label>
            <Input id="event-end" type="datetime-local" value={form.endsAt} onChange={set("endsAt")} required disabled={busy} />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div>
            <Label htmlFor="event-location" hint="Optional">Location</Label>
            <Input id="event-location" value={form.location} onChange={set("location")} maxLength={200} disabled={busy} />
          </div>
          <div>
            <Label htmlFor="event-audience">Who it&apos;s for</Label>
            <Select id="event-audience" value={form.audience} onChange={set("audience")} disabled={busy}>
              {Object.entries(AUDIENCE_LABEL).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          </div>
        </div>
        <MemberPicker id="event-hosts" label="Hosts" hint="They run check-in" people={people} value={form.hosts} onChange={(hosts) => setForm((f) => ({ ...f, hosts }))} disabled={busy} />
        {advanced ? (
          <div className="grid gap-4 rounded-2xl bg-mist p-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="event-open" hint="Blank: 30 min before">Check-in opens</Label>
              <Input id="event-open" type="datetime-local" value={form.checkInOpensAt} onChange={set("checkInOpensAt")} disabled={busy} />
            </div>
            <div>
              <Label htmlFor="event-close" hint="Blank: at the end">Check-in closes</Label>
              <Input id="event-close" type="datetime-local" value={form.checkInClosesAt} onChange={set("checkInClosesAt")} disabled={busy} />
            </div>
          </div>
        ) : (
          <button type="button" onClick={() => setAdvanced(true)} className="text-sm text-navy underline">
            Change the check-in window
          </button>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy || !form.name.trim()}>{busy ? "Saving…" : event ? "Save" : "Create event"}</Button>
        </div>
      </form>
    </Modal>
  );
}
