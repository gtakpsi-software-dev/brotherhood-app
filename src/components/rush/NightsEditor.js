"use client";

import { useRef, useState } from "react";
import Button from "@/components/ui/Button";
import { Input, Label, Select, Textarea } from "@/components/ui/Field";
import { sectionTitle } from "./seasonText";
import { addDays, nextNight, nightText } from "./nightTimes";

const KINDS = [
  { value: "open", label: "Open night", help: "On the public schedule. Rushees need at least one open night and a PIS to be eligible." },
  { value: "closed", label: "Closed night", help: "Invite only. Never on the public schedule; invited rushees see it once closed night invites are published." },
  { value: "event", label: "Pre-rush event", help: "On the public schedule as an event. No comments, check-in or eligibility." },
];

export const nightKind = (night) => night.kind || (night.isOpenNight ?? !/\bclosed\b/i.test(night.name) ? "open" : "closed");

const link = "hit min-h-10 text-sm text-ink-soft underline underline-offset-4 disabled:opacity-60";

function NightFields({ night, kind, update, remove, close, disabled }) {
  const [detailed, setDetailed] = useState(Boolean(night.details));
  const id = (field) => `night-${night.key}-${field}`;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <div className="min-w-0">
          <Label htmlFor={id("name")}>Name</Label>
          <Input id={id("name")} value={night.name} onChange={(e) => update({ name: e.target.value })} maxLength={60} required disabled={disabled} />
        </div>
        <div>
          <Label htmlFor={id("kind")}>Kind</Label>
          <Select id={id("kind")} value={kind.value} onChange={(e) => update({ kind: e.target.value })} disabled={disabled}>
            {KINDS.map((k) => (
              <option key={k.value} value={k.value}>{k.label}</option>
            ))}
          </Select>
        </div>
      </div>
      <p className="-mt-2 text-xs text-muted">{kind.help}</p>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <div className="col-span-2 sm:col-span-1">
          <Label htmlFor={id("date")}>Date</Label>
          <Input id={id("date")} type="date" value={night.date} onChange={(e) => update({ date: e.target.value })} disabled={disabled} />
        </div>
        <div>
          <Label htmlFor={id("from")}>From</Label>
          <Input id={id("from")} type="time" value={night.from} onChange={(e) => update({ from: e.target.value })} disabled={disabled} />
        </div>
        <div>
          <Label htmlFor={id("to")}>To</Label>
          <Input id={id("to")} type="time" value={night.to} onChange={(e) => update({ to: e.target.value })} disabled={disabled} />
        </div>
        {night.endDate && (
          <div className="col-span-2 sm:col-span-1">
            <Label htmlFor={id("end")}>Last day</Label>
            <Input id={id("end")} type="date" min={night.date} value={night.endDate} onChange={(e) => update({ endDate: e.target.value })} disabled={disabled} />
          </div>
        )}
      </div>
      <div>
        <Label htmlFor={id("location")}>Location</Label>
        <Input id={id("location")} value={night.location} onChange={(e) => update({ location: e.target.value })} maxLength={200} disabled={disabled} />
      </div>
      {detailed && (
        <div>
          <Label htmlFor={id("details")}>Details for rushees</Label>
          <Textarea id={id("details")} value={night.details} onChange={(e) => update({ details: e.target.value })} maxLength={1000} rows={2} disabled={disabled} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        {!detailed && <button type="button" className={link} onClick={() => setDetailed(true)} disabled={disabled}>Add details</button>}
        {!night.endDate && night.date && <button type="button" className={link} onClick={() => update({ endDate: addDays(night.date, 1) })} disabled={disabled}>Runs more than one day</button>}
        <button type="button" className={`${link} text-danger`} onClick={remove} disabled={disabled}>Remove</button>
        <Button size="sm" variant="outline" className="ml-auto" onClick={close} disabled={disabled}>Done</Button>
      </div>
    </div>
  );
}

export default function NightsEditor({ nights, onChange, zone, disabled }) {
  const nextKey = useRef(0);
  const [open, setOpen] = useState(null);

  const update = (key, changes) => onChange(nights.map((n) => (n.key === key ? { ...n, ...changes } : n)));
  const remove = (key) => {
    setOpen(null);
    onChange(nights.filter((n) => n.key !== key));
  };
  const add = () => {
    nextKey.current += 1;
    const key = `new-${nextKey.current}`;
    onChange([...nights, { key, id: null, ...nextNight(nights) }]);
    setOpen(key);
  };

  return (
    <section className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className={sectionTitle}>Nights and events</h3>
          <p className="mt-1 text-xs text-muted">Times are {zone}.</p>
        </div>
        <Button size="sm" variant="outline" className="shrink-0" onClick={add} disabled={disabled}>Add night</Button>
      </div>
      {nights.length === 0 && (
        <p className="rounded-[24px] border border-dashed border-line px-5 py-6 text-center text-sm text-muted">No nights yet. Add the first one.</p>
      )}
      <ul className="space-y-2.5">
        {nights.map((night) => {
          const kind = KINDS.find((k) => k.value === nightKind(night));
          const text = nightText(night);
          if (night.key === open) {
            return (
              <li key={night.key} className="rounded-[24px] border border-navy/25 bg-mist/50 p-4">
                <NightFields night={night} kind={kind} update={(changes) => update(night.key, changes)} remove={() => remove(night.key)} close={() => setOpen(null)} disabled={disabled} />
              </li>
            );
          }
          return (
            <li key={night.key}>
              <button
                type="button"
                onClick={() => setOpen(night.key)}
                disabled={disabled}
                className="flex w-full items-center justify-between gap-3 rounded-[22px] border border-line bg-paper px-4 py-3 text-left transition-colors hover:border-navy/40"
              >
                <span className="min-w-0">
                  <span className="block font-semibold text-ink">
                    {night.name || "No name"}
                    <span className="ml-2 text-xs font-normal text-muted">{kind.label}</span>
                  </span>
                  <span className={`block text-sm ${text ? "text-ink-soft" : "text-danger"}`}>{text || "No date and time yet"}</span>
                  {night.location && <span className="block truncate text-xs text-muted">{night.location}</span>}
                </span>
                <span className="shrink-0 text-sm text-ink-soft underline underline-offset-4">Edit</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
