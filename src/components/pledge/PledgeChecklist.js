"use client";

import { useState } from "react";
import { Input } from "@/components/ui/Field";

export default function PledgeChecklist({ id, people, value, onChange, disabled }) {
  const [query, setQuery] = useState("");
  const picked = new Set(value);
  const term = query.trim().toLowerCase();
  const shown = term ? people.filter((p) => p.name.toLowerCase().includes(term)) : people;
  const all = people.length > 0 && people.every((p) => picked.has(p.id));
  const toggle = (personId) => onChange(picked.has(personId) ? value.filter((v) => v !== personId) : [...value, personId]);

  return (
    <div className="overflow-hidden rounded-2xl border border-line">
      <div className="flex items-center gap-2 border-b border-line bg-mist/60 p-2">
        <Input id={id} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" className="h-10! rounded-xl!" disabled={disabled} />
        <button type="button" disabled={disabled} onClick={() => onChange(all ? [] : people.map((p) => p.id))} className="hit shrink-0 px-2 text-xs text-navy underline underline-offset-4">
          {all ? "Clear" : "Select all"}
        </button>
      </div>
      <ul className="max-h-56 divide-y divide-line overflow-y-auto">
        {shown.map((p) => (
          <li key={p.id}>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 text-sm text-ink hover:bg-mist/60">
              <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} disabled={disabled} className="h-4 w-4 accent-navy" />
              {p.name}
            </label>
          </li>
        ))}
        {!shown.length && <li className="px-3 py-3 text-sm text-muted">Nobody matches.</li>}
      </ul>
      <p className="border-t border-line px-3 py-2 text-xs text-muted">{value.length} selected</p>
    </div>
  );
}
