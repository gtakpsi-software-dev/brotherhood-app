"use client";

import { useMemo, useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { Input, Label } from "@/components/ui/Field";

const RESULTS = 6;

export default function PeoplePicker({ id, label, hint, people, value, onChange, disabled, placeholder = "Add by name" }) {
  const [query, setQuery] = useState("");
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const term = query.trim().toLowerCase();
  const matches = term ? people.filter((p) => !value.includes(p.id) && p.name.toLowerCase().includes(term)).slice(0, RESULTS) : [];

  return (
    <div>
      {label && <Label htmlFor={id} hint={hint}>{label}</Label>}
      {value.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {value.map((personId) => (
            <li key={personId} className="inline-flex items-center gap-1 rounded-full border border-line bg-mist py-1 pl-3 pr-1 text-sm text-ink">
              {byId.get(personId)?.name || "Former member"}
              <button
                type="button"
                onClick={() => onChange(value.filter((v) => v !== personId))}
                disabled={disabled}
                className="flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-paper"
                aria-label={`Remove ${byId.get(personId)?.name || "person"}`}
              >
                <XMarkIcon className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Input id={id} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={placeholder} autoComplete="off" disabled={disabled} />
      {matches.length > 0 && (
        <ul className="mt-1.5 overflow-hidden rounded-2xl border border-line bg-paper">
          {matches.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => {
                  onChange([...value, p.id]);
                  setQuery("");
                }}
                className="flex min-h-11 w-full items-center px-4 text-left text-sm text-ink hover:bg-mist"
              >
                {p.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
