"use client";

import { useRef } from "react";
import Button from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Field";
import { sectionTitle } from "./seasonText";

export default function NightsEditor({ nights, onChange, zone, disabled }) {
  const nextKey = useRef(0);
  const isOpen = (night) => night.isOpenNight ?? !/\bclosed\b/i.test(night.name);

  const update = (key, changes) => onChange(nights.map((n) => (n.key === key ? { ...n, ...changes } : n)));
  const remove = (key) => onChange(nights.filter((n) => n.key !== key));
  const add = () => {
    nextKey.current += 1;
    onChange([...nights, { key: `new-${nextKey.current}`, id: null, name: `Night ${nights.length + 1}`, startsAt: "", endsAt: "", location: "", details: "" }]);
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className={sectionTitle}>Nights</h3>
          <p className="mt-1 text-xs text-muted">Shown to rushees on the schedule. Times are {zone}.</p>
        </div>
        <Button size="sm" variant="outline" onClick={add} disabled={disabled}>Add night</Button>
      </div>
      {nights.length === 0 && (
        <p className="rounded-[24px] border border-dashed border-line px-5 py-6 text-center text-sm text-muted">No nights yet.</p>
      )}
      <ul className="space-y-3">
        {nights.map((night) => {
          const id = (field) => `night-${night.key}-${field}`;
          return (
            <li key={night.key} className="space-y-4 rounded-[24px] border border-line bg-mist/50 p-4">
              <div className="flex items-end gap-3">
                <div className="min-w-0 flex-1">
                  <Label htmlFor={id("name")}>Name</Label>
                  <Input id={id("name")} value={night.name} onChange={(e) => update(night.key, { name: e.target.value })} maxLength={60} required disabled={disabled} />
                </div>
                <Button size="sm" variant="ghost" className="mb-1 text-danger hover:bg-danger/5" onClick={() => remove(night.key)} disabled={disabled}>
                  Remove
                </Button>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor={id("start")}>Starts</Label>
                  <Input id={id("start")} type="datetime-local" value={night.startsAt} onChange={(e) => update(night.key, { startsAt: e.target.value })} disabled={disabled} />
                </div>
                <div>
                  <Label htmlFor={id("end")}>Ends</Label>
                  <Input id={id("end")} type="datetime-local" value={night.endsAt} onChange={(e) => update(night.key, { endsAt: e.target.value })} disabled={disabled} />
                </div>
              </div>
              <div>
                <Label htmlFor={id("location")}>Location</Label>
                <Input id={id("location")} value={night.location} onChange={(e) => update(night.key, { location: e.target.value })} maxLength={200} disabled={disabled} />
              </div>
              <div>
                <Label htmlFor={id("details")} hint="Optional">Details</Label>
                <Textarea id={id("details")} value={night.details} onChange={(e) => update(night.key, { details: e.target.value })} maxLength={1000} rows={2} disabled={disabled} />
              </div>
              <label className="flex cursor-pointer items-start gap-2.5 text-sm text-ink-soft">
                <input type="checkbox" checked={isOpen(night)} onChange={(e) => update(night.key, { isOpenNight: e.target.checked })} disabled={disabled} className="mt-0.5 h-4 w-4 shrink-0 accent-navy" />
                <span>Open night. Rushees need at least one open night and a PIS to be eligible.</span>
              </label>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
