"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MagnifyingGlassIcon } from "@heroicons/react/20/solid";
import { eventsAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import { Input } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";
import { eventTime } from "./pointsText";

const pill = (on, tone) =>
  `min-h-11 shrink-0 rounded-full border px-3.5 text-xs font-semibold transition-colors sm:min-h-9 ${
    on ? tone : "border-line text-ink-soft hover:border-navy hover:text-navy"
  }`;

function Person({ person, busy, onMark, onUnmark }) {
  const a = person.attendance;
  const detail = a ? `${a.method === "qr" ? "Scanned" : `Marked${a.markedBy ? ` by ${a.markedBy}` : ""}`} · ${eventTime(a.at)}` : person.status || (person.role === "pledge" ? "Pledge" : "");
  return (
    <li className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-ink">{person.name}</p>
        {detail && <p className="truncate text-xs text-muted">{detail}</p>}
      </div>
      {a && (
        <button type="button" disabled={busy} onClick={() => onMark(person, !a.late)} aria-pressed={a.late} className={pill(a.late, "border-gold bg-gold-soft text-gold-deep")}>
          Late
        </button>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={() => (a ? onUnmark(person) : onMark(person, false))}
        aria-pressed={Boolean(a)}
        aria-label={`${person.name} ${a ? "present" : "not marked"}`}
        className={pill(Boolean(a), "border-success bg-success text-paper")}
      >
        {a ? "Present" : "Mark"}
      </button>
    </li>
  );
}

export default function Roster({ eventId, onCount }) {
  const [people, setPeople] = useState(null);
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState(false);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await eventsAPI.roster(eventId);
      setPeople(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't load the roster."));
    }
  }, [eventId]);

  useEffect(() => {
    load();
  }, [load]);

  const present = people?.filter((p) => p.attendance).length || 0;
  useEffect(() => {
    if (people) onCount(present);
  }, [people, present, onCount]);

  const change = async (person, work, attendance) => {
    setBusy(person.id);
    setError("");
    try {
      const result = await work();
      setPeople((list) => list.map((p) => (p.id === person.id ? { ...p, attendance: attendance(result) } : p)));
    } catch (err) {
      setError(errorMessage(err, "Couldn't save that."));
    } finally {
      setBusy(null);
    }
  };

  const onMark = (person, late) =>
    change(person, () => eventsAPI.mark(eventId, person.id, late), ({ data }) => ({ ...person.attendance, markedBy: person.attendance?.markedBy || "you", ...data.data }));
  const onUnmark = (person) => change(person, () => eventsAPI.unmark(eventId, person.id), () => null);

  const shown = useMemo(() => {
    const term = query.trim().toLowerCase();
    return (people || []).filter((p) => (!only || p.attendance) && (!term || p.name.toLowerCase().includes(term)));
  }, [people, query, only]);

  if (!people) return error ? <Notice tone="error">{error}</Notice> : <Spinner />;

  return (
    <section className="overflow-hidden rounded-[30px] border border-line bg-paper">
      <div className="space-y-3 border-b border-line px-4 py-4 sm:px-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-ink-soft">Attendance</h2>
          <p className="text-sm text-muted">
            <span className="font-semibold text-navy">{present}</span> of {people.length}
          </p>
        </div>
        <div className="flex gap-2">
          <div className="relative min-w-0 flex-1">
            <MagnifyingGlassIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a member" aria-label="Find a member" className="h-11! pl-11!" />
          </div>
          <button type="button" onClick={() => setOnly((v) => !v)} aria-pressed={only} className={pill(only, "border-navy bg-navy text-paper")}>
            Present only
          </button>
        </div>
        <Notice tone="error">{error}</Notice>
      </div>
      {shown.length ? (
        <ul className="max-h-[60vh] divide-y divide-line overflow-y-auto overscroll-contain">
          {shown.map((p) => (
            <Person key={p.id} person={p} busy={busy === p.id} onMark={onMark} onUnmark={onUnmark} />
          ))}
        </ul>
      ) : (
        <p className="px-5 py-8 text-center text-sm text-muted">Nobody matches.</p>
      )}
    </section>
  );
}
