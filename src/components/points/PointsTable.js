"use client";

import { useMemo, useState } from "react";
import { ChevronDownIcon, ChevronUpIcon, MagnifyingGlassIcon } from "@heroicons/react/20/solid";
import { Input, PillSelect } from "@/components/ui/Field";
import { differenceTone, formatPoints } from "./pointsText";

const FIXED = [
  { key: "status", label: "Status" },
  { key: "tier", label: "Tier" },
  { key: "total", label: "Total" },
  { key: "needed", label: "Needed" },
  { key: "difference", label: "Diff" },
];

const valueOf = (row, key) => {
  if (key === "name") return `${row.lastName} ${row.firstName}`.toLowerCase();
  if (key.startsWith("cat:")) return row.cells[key.slice(4)] ?? 0;
  return row[key];
};

const compare = (a, b) => {
  if (a === b) return 0;
  if (a === null || a === undefined || a === "") return 1;
  if (b === null || b === undefined || b === "") return -1;
  return typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
};

function SortHeader({ label, sortKey, sort, onSort, className = "", title }) {
  const active = sort.key === sortKey;
  const Icon = active && sort.dir === "desc" ? ChevronDownIcon : ChevronUpIcon;
  return (
    <th scope="col" aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={`bg-mist p-0 text-left font-semibold ${className}`}>
      <button
        type="button"
        title={title}
        onClick={() => onSort(sortKey)}
        className="flex w-full items-center gap-1 whitespace-nowrap px-3 py-2.5 text-[11px] uppercase tracking-[0.12em] text-ink-soft hover:text-navy"
      >
        <span className="max-w-[9rem] truncate">{label}</span>
        <Icon className={`h-4 w-4 shrink-0 ${active ? "text-navy" : "text-transparent"}`} aria-hidden />
      </button>
    </th>
  );
}

export default function PointsTable({ table, onCell, onMember }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState({ key: "name", dir: "asc" });

  const columns = useMemo(
    () => [...table.categories.map((c) => ({ key: c.id, label: c.name, cap: c.cap })), ...(table.hasOther ? [{ key: "other", label: "Other", cap: null }] : [])],
    [table]
  );

  const statuses = useMemo(() => [...new Set(table.rows.map((r) => r.status))].sort((a, b) => compare(a, b)), [table]);

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    const filtered = table.rows.filter(
      (r) => (!term || r.name.toLowerCase().includes(term) || r.email.toLowerCase().includes(term)) && (!status || r.status === (status === "none" ? "" : status))
    );
    const sign = sort.dir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => sign * compare(valueOf(a, sort.key), valueOf(b, sort.key)) || compare(valueOf(a, "name"), valueOf(b, "name")));
  }, [table, query, status, sort]);

  const onSort = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "name" || key === "status" || key === "tier" ? "asc" : "desc" }));

  const below = rows.filter((r) => r.difference !== null && r.difference < 0).length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <MagnifyingGlassIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search members" aria-label="Search members" className="h-11! pl-11!" />
        </div>
        <PillSelect aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {statuses.map((s) => (
            <option key={s || "none"} value={s || "none"}>{s || "No status"}</option>
          ))}
        </PillSelect>
        <p className="w-full text-xs text-muted sm:ml-auto sm:w-auto">
          {rows.length} {rows.length === 1 ? "member" : "members"}
          {below > 0 && ` · ${below} below what they need`}
        </p>
      </div>

      <div className="overflow-x-auto overscroll-x-contain rounded-[24px] border border-line bg-paper">
        <table className="min-w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <SortHeader label="Member" sortKey="name" sort={sort} onSort={onSort} className="sticky left-0 z-20 min-w-[10.5rem] border-b border-r border-line sm:min-w-[13rem]" />
              {FIXED.map((c) => (
                <SortHeader key={c.key} label={c.label} sortKey={c.key} sort={sort} onSort={onSort} className="border-b border-line" />
              ))}
              {columns.map((c) => (
                <SortHeader
                  key={c.key}
                  label={c.label}
                  title={c.cap !== null ? `${c.label} · capped at ${c.cap}` : c.label}
                  sortKey={`cat:${c.key}`}
                  sort={sort}
                  onSort={onSort}
                  className="border-b border-l border-line"
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="group">
                <th scope="row" className="sticky left-0 z-10 border-b border-r border-line bg-paper p-0 text-left font-normal group-hover:bg-gold-soft">
                  <button type="button" onClick={() => onMember(r)} className="block w-full truncate px-3 py-2.5 text-left text-ink hover:text-navy hover:underline">
                    {r.name}
                    {r.role === "pledge" && <span className="ml-1.5 text-[11px] uppercase tracking-[0.1em] text-gold-deep">Pledge</span>}
                  </button>
                </th>
                <td className="whitespace-nowrap border-b border-line px-3 py-2.5 text-ink-soft group-hover:bg-gold-soft/50">{r.status || <span className="text-muted">—</span>}</td>
                <td className="whitespace-nowrap border-b border-line px-3 py-2.5 text-ink-soft group-hover:bg-gold-soft/50">{r.tier || <span className="text-muted">—</span>}</td>
                <td className="whitespace-nowrap border-b border-line px-3 py-2.5 text-right font-semibold tabular-nums text-navy group-hover:bg-gold-soft/50">{formatPoints(r.total)}</td>
                <td className="whitespace-nowrap border-b border-line px-3 py-2.5 text-right tabular-nums text-ink-soft group-hover:bg-gold-soft/50">{formatPoints(r.needed)}</td>
                <td className={`whitespace-nowrap border-b border-line px-3 py-2.5 text-right tabular-nums group-hover:bg-gold-soft/50 ${differenceTone(r.difference)}`}>
                  {r.difference === null ? "—" : formatPoints(r.difference)}
                </td>
                {columns.map((c) => {
                  const value = r.cells[c.key];
                  return (
                    <td key={c.key} className="border-b border-l border-line p-0 group-hover:bg-gold-soft/50">
                      <button
                        type="button"
                        onClick={() => onCell(r, c)}
                        aria-label={`${r.name}, ${c.label}: ${value ?? 0}`}
                        className={`block w-full px-3 py-2.5 text-right tabular-nums hover:bg-navy/5 hover:text-navy ${value ? "text-ink" : "text-muted/60"}`}
                      >
                        {value ? formatPoints(value) : "·"}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={6 + columns.length} className="px-5 py-10 text-center text-muted">No members match.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
