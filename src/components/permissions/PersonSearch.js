"use client";

import { useState } from "react";
import { Input, Label } from "@/components/ui/Field";
import { nameOf } from "./permissionText";

const RESULTS = 6;

export default function PersonSearch({ id, label, people, onPick, action = "Pick", placeholder = "Search by name or email" }) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const matches = term
    ? people.filter((p) => `${nameOf(p)} ${p.email || ""}`.toLowerCase().includes(term)).slice(0, RESULTS)
    : [];

  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={placeholder} autoComplete="off" />
      {matches.length > 0 && (
        <ul className="mt-1.5 overflow-hidden rounded-2xl border border-line bg-paper">
          {matches.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(p);
                  setQuery("");
                }}
                className="flex min-h-11 w-full items-center justify-between gap-3 px-4 text-left text-sm text-ink hover:bg-mist"
              >
                <span className="min-w-0 truncate">{nameOf(p)}</span>
                <span className="shrink-0 text-xs text-muted">{p.role} · {action}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {term && !matches.length && <p className="mt-1.5 text-sm text-muted">No one matches.</p>}
    </div>
  );
}
