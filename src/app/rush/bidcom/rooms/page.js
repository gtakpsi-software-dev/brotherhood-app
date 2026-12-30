"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeftIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import LiveGate from "@/components/rush/LiveGate";
import Button from "@/components/ui/Button";
import { Input, Label, PillSelect } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const BIDCOM_ONLY = { title: "Bid committee only", description: "Rooms are for this season's bid committee and its chairs." };
const GROUPS = [1, 2];
const panel = "rounded-[28px] border border-line bg-paper p-4 sm:p-5";
const heading = "font-display text-sm uppercase tracking-[0.18em] text-ink";
const RESULTS = 6;

const dayLabel = (date) => new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });

const emptyGroup = () => ({ room: "", leadId: "", scribeId: "", memberIds: [], standbyIds: [] });

const draftOf = (night, stage) => ({
  stage: night?.stage || stage,
  groups: GROUPS.map((n) => {
    const g = night?.groups.find((x) => x.n === n);
    if (!g) return emptyGroup();
    return {
      room: g.room,
      leadId: g.lead?.id || "",
      scribeId: g.scribe?.id || "",
      memberIds: g.people.filter((p) => !p.standby).map((p) => p.id),
      standbyIds: g.people.filter((p) => p.standby).map((p) => p.id),
    };
  }),
});

function StandbyPicker({ id, people, taken, onAdd, disabled }) {
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const matches = term ? people.filter((p) => !p.committee && !taken.has(p.id) && p.name.toLowerCase().includes(term)).slice(0, RESULTS) : [];
  return (
    <div>
      <Label htmlFor={id} hint="Brothers covering tonight only">Add standby</Label>
      <Input id={id} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name" autoComplete="off" disabled={disabled} />
      {matches.length > 0 && (
        <ul className="mt-1.5 overflow-hidden rounded-2xl border border-line bg-paper">
          {matches.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => { onAdd(p.id); setQuery(""); }} className="flex min-h-11 w-full items-center px-4 text-left text-sm text-ink hover:bg-mist">
                {p.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function GroupEditor({ n, group, other, committee, people, names, onChange, disabled }) {
  const inGroup = [...group.memberIds, ...group.standbyIds];
  const taken = new Set([...inGroup, ...other.memberIds, ...other.standbyIds]);
  const rolesWithout = (id) => ({ leadId: group.leadId === id ? "" : group.leadId, scribeId: group.scribeId === id ? "" : group.scribeId });
  const toggle = (id) =>
    onChange(
      group.memberIds.includes(id)
        ? { ...group, ...rolesWithout(id), memberIds: group.memberIds.filter((m) => m !== id) }
        : { ...group, memberIds: [...group.memberIds, id] }
    );
  const dropStandby = (id) => onChange({ ...group, ...rolesWithout(id), standbyIds: group.standbyIds.filter((s) => s !== id) });
  const setLead = (id) => onChange({ ...group, leadId: id, scribeId: group.scribeId === id ? "" : group.scribeId });

  return (
    <section className={`${panel} space-y-4`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={heading}>Bid Comm {n}</h2>
        <span className="text-xs text-muted">{n === 1 ? "Top of the list down" : "Bottom of the list up"} · {inGroup.length} people</span>
      </div>
      <div>
        <Label htmlFor={`room-${n}`}>Room</Label>
        <Input id={`room-${n}`} value={group.room} maxLength={40} onChange={(e) => onChange({ ...group, room: e.target.value })} placeholder="Optional, like Room 101" disabled={disabled} />
      </div>
      <div>
        <p className="mb-1.5 text-sm text-ink-soft">Members</p>
        <div className="flex flex-wrap gap-1.5">
          {committee.map((p) => {
            const on = group.memberIds.includes(p.id);
            const elsewhere = !on && taken.has(p.id);
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={on}
                disabled={disabled || elsewhere}
                onClick={() => toggle(p.id)}
                className={`min-h-10 rounded-full border px-3 text-sm transition-colors disabled:opacity-40 ${on ? "border-navy bg-navy text-paper" : "border-line bg-paper text-ink-soft hover:border-navy/40"}`}
              >
                {p.name}
              </button>
            );
          })}
          {!committee.length && <p className="text-sm text-muted">Pick the season&apos;s bid committee in rush admin first.</p>}
        </div>
      </div>
      {group.standbyIds.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {group.standbyIds.map((id) => (
            <li key={id} className="inline-flex items-center gap-1 rounded-full border border-gold/50 bg-gold-soft py-1 pl-3 pr-1 text-sm text-gold-deep">
              {names.get(id) || "A brother"} · standby
              <button type="button" onClick={() => dropStandby(id)} disabled={disabled} aria-label={`Remove ${names.get(id) || "standby"}`} className="hit flex h-9 w-9 items-center justify-center rounded-full hover:bg-paper">
                <XMarkIcon className="h-4 w-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {people.length > 0 && <StandbyPicker id={`standby-${n}`} people={people} taken={taken} disabled={disabled} onAdd={(id) => onChange({ ...group, standbyIds: [...group.standbyIds, id] })} />}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <span className="inline-flex items-center gap-2">
          <label htmlFor={`lead-${n}`} className="text-sm text-ink-soft">Lead</label>
          <PillSelect id={`lead-${n}`} value={group.leadId} onChange={(e) => setLead(e.target.value)} disabled={disabled || !inGroup.length}>
            <option value="">Pick a lead</option>
            {inGroup.map((id) => (
              <option key={id} value={id}>{names.get(id) || "A brother"}</option>
            ))}
          </PillSelect>
        </span>
        <span className="inline-flex items-center gap-2">
          <label htmlFor={`scribe-${n}`} className="text-sm text-ink-soft">Scribe</label>
          <PillSelect id={`scribe-${n}`} value={group.scribeId} onChange={(e) => onChange({ ...group, scribeId: e.target.value })} disabled={disabled || !group.leadId}>
            <option value="">Same as lead</option>
            {inGroup.filter((id) => id !== group.leadId).map((id) => (
              <option key={id} value={id}>{names.get(id) || "A brother"}</option>
            ))}
          </PillSelect>
        </span>
      </div>
      <p className="text-xs text-muted">The lead and scribe write the notes and mark invites. Everyone else in the group reads along.</p>
    </section>
  );
}

function ReadOnly({ night }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {night.groups.map((g) => (
        <section key={g.n} className={`${panel} space-y-3`}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className={heading}>{g.label}</h2>
            {g.room && <span className="text-xs text-muted">{g.room}</span>}
          </div>
          <ul className="flex flex-wrap gap-1.5">
            {g.people.map((p) => (
              <li key={p.id} className={`rounded-full border px-3 py-1 text-sm ${p.lead ? "border-navy bg-navy text-paper" : p.standby ? "border-gold/50 bg-gold-soft text-gold-deep" : "border-line bg-mist text-ink-soft"}`}>
                {p.name}
                {p.lead ? " · lead" : p.scribe ? " · scribe" : p.standby ? " · standby" : ""}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Editor({ data, date, onSaved }) {
  const night = data.nights.find((n) => n.date === date);
  const [draft, setDraft] = useState(() => draftOf(night, data.stage));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const names = useMemo(() => new Map([...data.people, ...data.committee].map((p) => [p.id, p.name])), [data]);
  const committee = useMemo(() => {
    const admins = data.people.filter((p) => p.admin && !p.committee);
    return [...data.committee, ...admins];
  }, [data]);
  const setGroup = (index, group) => setDraft((current) => ({ ...current, groups: current.groups.map((g, i) => (i === index ? group : g)) }));

  const call = async (request, fallback) => {
    setBusy(true);
    setError("");
    try {
      const { data: res } = await request();
      onSaved(res.data);
    } catch (err) {
      setError(errorMessage(err, fallback));
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    call(
      () =>
        rushAPI.saveBidcomNight(date, {
          stage: draft.stage,
          groups: draft.groups.map((g) => ({ room: g.room.trim(), leadId: g.leadId || null, scribeId: g.scribeId || null, memberIds: g.memberIds, standbyIds: g.standbyIds })),
        }),
      "Couldn't save the rooms."
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="night-stage" className="text-sm text-ink-soft">Scribing template</label>
        <PillSelect id="night-stage" value={draft.stage} onChange={(e) => setDraft((current) => ({ ...current, stage: e.target.value }))} disabled={busy}>
          {data.stages.map((s) => (
            <option key={s.key} value={s.key}>{s.label}</option>
          ))}
        </PillSelect>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {GROUPS.map((n, index) => (
          <GroupEditor
            key={n}
            n={n}
            group={draft.groups[index]}
            other={draft.groups[1 - index]}
            committee={committee}
            people={data.people}
            names={names}
            onChange={(group) => setGroup(index, group)}
            disabled={busy}
          />
        ))}
      </div>
      <Notice tone="error">{error}</Notice>
      <div className="flex flex-wrap justify-end gap-2">
        {night && (
          <Button variant="ghost" className="text-danger hover:bg-danger/5" onClick={() => call(() => rushAPI.removeBidcomNight(date), "Couldn't remove the night.")} disabled={busy}>
            Remove night
          </Button>
        )}
        <Button onClick={save} disabled={busy}>{busy ? "Saving..." : "Save rooms"}</Button>
      </div>
    </div>
  );
}

function Rooms() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [date, setDate] = useState(null);
  const [extra, setExtra] = useState("");

  useEffect(() => {
    rushAPI
      .bidcomNights()
      .then(({ data: res }) => setData(res.data))
      .catch((err) => setError(errorMessage(err, "Couldn't load the rooms.")));
  }, []);

  if (!data) return error ? <div className="mx-auto max-w-xl px-5 py-12"><Notice tone="error">{error}</Notice></div> : <Spinner className="flex-1" />;

  const selected = date || data.tonight;
  const dates = [...new Set([data.tonight, ...data.nights.map((n) => n.date), ...(extra ? [extra] : [])])].sort();
  const night = data.nights.find((n) => n.date === selected);

  return (
    <div className="mx-auto w-full max-w-6xl flex-1 space-y-5 px-4 pb-12 pt-3 sm:px-8 sm:pt-6">
      <Link href="/rush/bidcom" className="hit -ml-1 inline-flex min-h-10 items-center gap-1 text-sm text-ink-soft">
        <ChevronLeftIcon className="h-4 w-4" aria-hidden />
        Back to bid committee
      </Link>
      <div className="space-y-1">
        <h1 className="font-display text-3xl uppercase tracking-[0.06em] text-navy">Rooms</h1>
        <p className="text-sm text-ink-soft">Two groups meet in separate rooms. Bid Comm 1 starts at the top of the list, Bid Comm 2 at the bottom, and nobody is discussed twice a night.</p>
      </div>
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Night">
        {dates.map((d) => {
          const on = d === selected;
          const set = data.nights.some((n) => n.date === d);
          return (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setDate(d)}
              className={`min-h-10 shrink-0 rounded-full border px-3.5 text-sm ${on ? "border-navy bg-navy text-paper" : "border-line bg-paper text-ink-soft"}`}
            >
              {d === data.tonight ? "Tonight" : dayLabel(d)}
              {!set && <span className="ml-1 opacity-60">· not set</span>}
            </button>
          );
        })}
        {data.canManage && (
          <label className="flex min-h-10 shrink-0 items-center gap-2 rounded-full border border-dashed border-line px-3 text-sm text-ink-soft">
            Another night
            <input type="date" value={extra} onChange={(e) => { setExtra(e.target.value); if (e.target.value) setDate(e.target.value); }} className="bg-transparent text-sm" />
          </label>
        )}
      </div>
      <p className="text-sm text-muted">{dayLabel(selected)}{night?.updatedBy && ` · last set by ${night.updatedBy}`}</p>
      {data.canManage ? (
        <Editor key={`${selected}-${night?.updatedAt || ""}`} data={data} date={selected} onSaved={setData} />
      ) : night ? (
        <ReadOnly night={night} />
      ) : (
        <p className="rounded-[22px] border border-dashed border-line bg-paper px-4 py-6 text-center text-sm text-muted">No rooms set for this night yet.</p>
      )}
    </div>
  );
}

export default function RoomsPage() {
  return (
    <ProtectedRoute role="brother">
      <LiveGate permission={["rush.bidcom", "rush.bidcom.manage"]} denied={BIDCOM_ONLY}>{() => <Rooms />}</LiveGate>
    </ProtectedRoute>
  );
}
