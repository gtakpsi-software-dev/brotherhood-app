"use client";

import { useMemo, useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { Input, Label } from "@/components/ui/Field";

const RESULTS = 6;

const nameOf = (person) => `${person.firstName} ${person.lastName}`;

export default function MemberPicker({ id, label, hint, people, value, onChange, disabled }) {
  const [query, setQuery] = useState("");
  const byId = useMemo(() => new Map(people.map((p) => [String(p.id), p])), [people]);
  const term = query.trim().toLowerCase();
  const matches = term
    ? people.filter((p) => !value.includes(String(p.id)) && nameOf(p).toLowerCase().includes(term)).slice(0, RESULTS)
    : [];

  return (
    <div>
      <Label htmlFor={id} hint={hint}>{label}</Label>
      {value.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {value.map((personId) => (
            <li key={personId} className="inline-flex items-center gap-1 rounded-full border border-line bg-mist py-1 pl-3 pr-1 text-sm text-ink">
              {byId.has(personId) ? nameOf(byId.get(personId)) : "Former member"}
              <button
                type="button"
                onClick={() => onChange(value.filter((v) => v !== personId))}
                disabled={disabled}
                className="hit -my-0.5 flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-paper"
                aria-label={`Remove ${byId.has(personId) ? nameOf(byId.get(personId)) : "person"}`}
              >
                <XMarkIcon className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Input id={id} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Add a brother by name" autoComplete="off" disabled={disabled} />
      {matches.length > 0 && (
        <ul className="mt-1.5 overflow-hidden rounded-2xl border border-line bg-paper">
          {matches.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => {
                  onChange([...value, String(p.id)]);
                  setQuery("");
                }}
                className="flex min-h-11 w-full items-center justify-between px-4 text-left text-sm text-ink hover:bg-mist"
              >
                {nameOf(p)}
                <span className="text-xs text-muted">{p.role}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
