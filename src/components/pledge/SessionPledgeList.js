"use client";

import { useState } from "react";
import { CheckCircleIcon, MegaphoneIcon } from "@heroicons/react/24/solid";
import Avatar from "@/components/ui/Avatar";
import { Input, Select } from "@/components/ui/Field";

const optionNote = (p, mode) => {
  if (mode !== "summaries") return p.notes ? " · notes" : "";
  if (p.released) return " · released";
  return p.summary ? " · summary" : "";
};

function Marks({ p, current, mode }) {
  return (
    <span className="flex shrink-0 items-center gap-1">
      {current && <MegaphoneIcon className="h-4 w-4 text-gold-deep" aria-label="Being discussed" />}
      {mode === "summaries" ? (
        <>
          {p.released ? <span className="text-[0.65rem] uppercase tracking-[0.12em] text-success">Released</span> : p.summary && <span className="text-[0.65rem] uppercase tracking-[0.12em] text-gold-deep">Summary</span>}
        </>
      ) : (
        p.notes && <CheckCircleIcon className="h-4 w-4 text-success" aria-label="Has notes" />
      )}
    </span>
  );
}

export default function SessionPledgeList({ pledges, selected, current, onSelect, mode = "scribe" }) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const shown = term ? pledges.filter((p) => p.name.toLowerCase().includes(term)) : pledges;

  return (
    <>
      <div className="lg:hidden">
        <Select aria-label="Pledge" value={selected || ""} onChange={(e) => onSelect(e.target.value)}>
          {pledges.map((p) => (
            <option key={p.id} value={p.id}>{`${p.name}${p.id === current ? " (discussing)" : ""}${optionNote(p, mode)}`}</option>
          ))}
        </Select>
      </div>
      <aside className="hidden overflow-hidden rounded-[26px] border border-line bg-paper lg:sticky lg:top-[calc(var(--header-h)+1rem)] lg:block">
        <div className="border-b border-line p-2">
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search pledges" aria-label="Search pledges" className="h-10! rounded-xl!" />
        </div>
        <ul className="max-h-[calc(100vh-14rem)] overflow-y-auto py-1">
          {shown.map((p) => {
            const active = p.id === selected;
            const isCurrent = p.id === current;
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => onSelect(p.id)}
                  aria-current={active ? "true" : undefined}
                  className={`flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors ${
                    active ? "bg-navy text-paper" : isCurrent ? "bg-gold-soft text-ink" : "text-ink hover:bg-mist"
                  }`}
                >
                  <Avatar name={p.name} photoUrl={p.photoUrl} size="sm" tone={active ? "gold" : "ink"} />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <Marks p={p} current={isCurrent} mode={mode} />
                </button>
              </li>
            );
          })}
          {!shown.length && <li className="px-3 py-3 text-sm text-muted">Nobody matches.</li>}
        </ul>
      </aside>
    </>
  );
}
