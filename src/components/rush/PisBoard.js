"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ExclamationTriangleIcon, LockClosedIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import { formatWhen } from "@/lib/zonedTime";
import Button from "@/components/ui/Button";
import { PillSelect } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";
import { PIS_STATUS, groupByDay, slotTime, slotWhen } from "./pisText";
import { card, sectionTitle } from "./seasonText";

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const chip = "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.7rem] leading-tight";

function Confirm({ label, question, onConfirm, busy, variant = "primary" }) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button size="sm" variant={variant} onClick={() => setOpen(true)} disabled={busy}>{label}</Button>;
  return (
    <div className="flex w-full flex-wrap items-center gap-2 rounded-2xl border border-gold/40 bg-gold-soft/60 p-3 sm:w-auto">
      <p className="min-w-0 flex-1 text-sm text-ink-soft">{question}</p>
      <Button size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
      <Button size="sm" onClick={() => onConfirm().finally(() => setOpen(false))} disabled={busy}>{busy ? "Working..." : label}</Button>
    </div>
  );
}

function Editor({ board, interview, people, rushee, run, onClose }) {
  const slot = board.slots.find((s) => s.id === interview.slotId);
  const [slotId, setSlotId] = useState(interview.slotId);
  const [picked, setPicked] = useState(interview.interviewerIds);
  const free = board.brothers.filter((b) => b.slotIds.includes(slotId));
  const others = board.brothers.filter((b) => !b.slotIds.includes(slotId) && !picked.includes(b.id));
  const toggle = (id) => setPicked((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
  const moved = slotId !== interview.slotId;
  const changed = moved || picked.join() !== interview.interviewerIds.join();

  const save = () =>
    run(() => rushAPI.updatePisInterview(interview.id, { ...(moved && { slotId }), interviewerIds: picked }), `Saved ${rushee.firstName}'s interview.`).then((ok) => ok && onClose());

  return (
    <div className="space-y-3 rounded-2xl border border-navy/20 bg-mist/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`move-${interview.id}`} className="text-xs text-muted">Slot</label>
        <PillSelect id={`move-${interview.id}`} value={slotId} onChange={(e) => setSlotId(e.target.value)}>
          {board.slots
            .filter((s) => !s.closed || s.id === interview.slotId)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {slotWhen(s, board.timezone)} ({board.interviews.filter((i) => i.slotId === s.id).length}/{s.capacity})
              </option>
            ))}
        </PillSelect>
      </div>
      <div className="space-y-1.5">
        <p className="text-xs text-muted">Interviewers {moved ? "free then" : `free at ${slotTime(slot, board.timezone)}`} · load in brackets</p>
        <div className="flex flex-wrap gap-1.5">
          {[...free, ...board.brothers.filter((b) => picked.includes(b.id) && !b.slotIds.includes(slotId))].map((b) => (
            <button
              key={b.id}
              type="button"
              aria-pressed={picked.includes(b.id)}
              onClick={() => toggle(b.id)}
              className={`min-h-9 rounded-full border px-3 text-xs ${picked.includes(b.id) ? "border-navy bg-navy text-paper" : "border-line bg-paper text-ink-soft hover:border-navy"}`}
            >
              {b.name} ({b.load})
            </button>
          ))}
          {others.length > 0 && (
            <PillSelect aria-label="Add someone not marked free" value="" onChange={(e) => e.target.value && toggle(e.target.value)}>
              <option value="">Someone else...</option>
              {others.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </PillSelect>
          )}
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        {interview.status === "scheduled" && (
          <Button size="sm" variant="ghost" className="text-danger hover:bg-danger/5" onClick={() => run(() => rushAPI.removePisInterview(interview.id), `Took ${rushee.firstName} off the schedule.`)}>
            Unschedule
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => run(() => rushAPI.reopenPisRushee(rushee.id), `${rushee.firstName} can change their availability again.`)}>Reopen availability</Button>
        {interview.manual && <Button size="sm" variant="ghost" onClick={() => run(() => rushAPI.updatePisInterview(interview.id, { manual: false }), "Unlocked. The next build may move it.")}>Unlock</Button>}
        <Button size="sm" variant="outline" onClick={onClose}>Close</Button>
        <Button size="sm" onClick={save} disabled={!changed}>Save</Button>
      </div>
      <p className="text-[0.7rem] text-muted">{people(picked).length ? `Picked: ${people(picked).join(", ")}` : "No interviewers picked."}</p>
    </div>
  );
}

function InterviewRow({ board, interview, rushee, people, run, editing, onEdit }) {
  const status = PIS_STATUS[interview.status];
  const need = board.settings.interviewersPerSlot - interview.interviewerIds.length;
  return (
    <li className="space-y-2 py-2.5 first:pt-0 last:pb-0">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">
            {rushee.firstName} {rushee.lastName}
          </p>
          <p className="truncate text-xs text-ink-soft">{people(interview.interviewerIds).join(", ") || "No interviewers"}</p>
          <div className="mt-1 flex flex-wrap gap-1">
            {interview.status !== "scheduled" && <span className={`${chip} ${status.className}`}>{status.label}</span>}
            {interview.manual && (
              <span className={`${chip} border-line bg-mist text-ink-soft`}>
                <LockClosedIcon className="h-3 w-3" aria-hidden />
                Locked
              </span>
            )}
            {need > 0 && (
              <span className={`${chip} border-danger/30 bg-danger/5 text-danger`}>
                <ExclamationTriangleIcon className="h-3 w-3" aria-hidden />
                Needs {need}
              </span>
            )}
            {rushee.unpublished && <span className={`${chip} border-gold/50 bg-gold-soft text-gold-deep`}>Not published</span>}
          </div>
        </div>
        {!editing && <Button size="sm" variant="ghost" className="-mr-2 shrink-0" onClick={onEdit}>Edit</Button>}
      </div>
      {editing && <Editor board={board} interview={interview} people={people} rushee={rushee} run={run} onClose={() => onEdit(null)} />}
    </li>
  );
}

function SlotCard({ board, slot, interviews, rusheeById, people, run, editing, setEditing }) {
  const staffed = Math.floor(slot.brothersAvailable / board.settings.interviewersPerSlot);
  return (
    <section className={`rounded-[24px] border bg-paper p-3.5 ${slot.closed ? "border-dashed border-line opacity-70" : "border-line"}`}>
      <header className="mb-2.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h4 className="font-display text-sm tracking-[0.06em] text-navy">
          {slotTime(slot, board.timezone)}
          {slot.fallback && <span className="ml-2 font-sans text-[0.7rem] uppercase tracking-[0.12em] text-gold-deep">Backup</span>}
          {slot.closed && <span className="ml-2 font-sans text-[0.7rem] uppercase tracking-[0.12em] text-muted">Closed</span>}
        </h4>
        <p className={`text-xs ${interviews.length > staffed ? "text-danger" : "text-muted"}`}>
          {interviews.length}/{slot.capacity} · {plural(slot.brothersAvailable, "brother")} · {plural(slot.rusheesAvailable, "rushee")} free
        </p>
      </header>
      {interviews.length ? (
        <ul className="divide-y divide-line">
          {interviews.map((i) => (
            <InterviewRow
              key={i.id}
              board={board}
              interview={i}
              rushee={rusheeById.get(i.rusheeId)}
              people={people}
              run={run}
              editing={editing === i.id}
              onEdit={(next) => setEditing(next === null ? null : i.id)}
            />
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted">No one yet.</p>
      )}
    </section>
  );
}

function Unplaced({ board, rushees, run }) {
  const open = board.slots.filter((s) => !s.closed && board.interviews.filter((i) => i.slotId === s.id).length < s.capacity);
  return (
    <section className={`${card} space-y-3`}>
      <div>
        <h3 className={sectionTitle}>Not scheduled · {rushees.length}</h3>
        <p className="mt-1 text-xs text-muted">Place someone by hand, or reopen their availability so they can pick more times.</p>
      </div>
      <ul className="grid gap-2 lg:grid-cols-2">
        {rushees.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-mist/40 px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-ink">{r.firstName} {r.lastName}</p>
              <p className="text-xs text-muted">
                {r.slotIds.length ? `Free for ${r.slotIds.length} time${r.slotIds.length === 1 ? "" : "s"}, all full` : "Hasn't picked any times"}
                {r.flexWindow && " · flex"}
                {r.reopened && " · reopened"}
              </p>
            </div>
            <PillSelect aria-label={`Place ${r.firstName}`} value="" onChange={(e) => e.target.value && run(() => rushAPI.placePisRushee(r.id, e.target.value), `Placed ${r.firstName}.`)}>
              <option value="">Place in...</option>
              {open.map((s) => (
                <option key={s.id} value={s.id}>
                  {r.slotIds.includes(s.id) ? "★ " : ""}{slotWhen(s, board.timezone)}
                </option>
              ))}
            </PillSelect>
            {!r.reopened && (
              <Button size="sm" variant="ghost" onClick={() => run(() => rushAPI.reopenPisRushee(r.id), `${r.firstName} can change their availability again.`)}>Reopen</Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function PisBoard({ season }) {
  const [board, setBoard] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState(null);

  const load = useCallback(() => {
    rushAPI
      .pisBoard()
      .then(({ data }) => setBoard(data.data))
      .catch((err) => setError(errorMessage(err, "Couldn't load the schedule.")));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (request, message) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data } = await request();
      setBoard(data.data.board || data.data);
      setNotice(typeof message === "function" ? message(data.data) : message);
      return true;
    } catch (err) {
      setError(errorMessage(err, "That didn't work."));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const rusheeById = useMemo(() => new Map((board?.rushees || []).map((r) => [r.id, r])), [board]);
  const nameById = useMemo(() => new Map((board?.brothers || []).map((b) => [b.id, b.name])), [board]);
  const people = (ids) => ids.map((id) => nameById.get(id) || "Former brother");

  if (!board) return <div className={card}>{error ? <Notice tone="error">{error}</Notice> : <Spinner />}</div>;

  const interviews = board.interviews.filter((i) => rusheeById.has(i.rusheeId));
  const unplaced = board.rushees.filter((r) => !r.interviewId);
  const understaffed = interviews.filter((i) => i.understaffed).length;
  const loads = board.brothers.map((b) => b.load).filter((n) => n > 0);
  const built = (data) => {
    const r = data.report;
    return `Placed ${r.placed}. ${r.unplaced.length ? `${r.unplaced.length} not placed. ` : ""}${r.understaffed.length ? `${r.understaffed.length} short on interviewers.` : "Everyone has interviewers."}`;
  };

  return (
    <div className="space-y-5">
      <section className={`${card} space-y-4`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className={sectionTitle}>Schedule</h3>
            <p className="mt-1 text-sm text-ink-soft">
              {interviews.length} of {board.rushees.length} rushees scheduled · {unplaced.length} not scheduled · {understaffed} short on interviewers
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {board.brothers.length} brothers gave times{loads.length ? ` · ${Math.min(...loads)}–${Math.max(...loads)} interviews each` : ""}
              {board.builtAt && ` · built ${formatWhen(board.builtAt, board.timezone)}`}
              {board.publishedAt && ` · published ${formatWhen(board.publishedAt, board.timezone)}`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Confirm
              label="Build schedule"
              variant="outline"
              busy={busy}
              question="Place everyone who isn't locked, done or published yet? Locked and published interviews stay put."
              onConfirm={() => run(() => rushAPI.buildPisSchedule(), built)}
            />
            <Confirm
              label={board.pending ? `Publish ${board.pending}` : "Publish"}
              busy={busy || !board.pending}
              question={`Send ${board.pending} ${board.pending === 1 ? "time" : "times"} to the rush site? Rushees see their time and ${board.settings.locationText || "the location"}.`}
              onConfirm={() => run(() => rushAPI.publishPisSchedule(), (data) => `Published ${data.updated} ${data.updated === 1 ? "change" : "changes"}.`)}
            />
          </div>
        </div>
        <Notice tone="success">{notice}</Notice>
        <Notice tone="error">{error}</Notice>
      </section>
      {unplaced.length > 0 && <Unplaced board={board} rushees={unplaced} run={run} />}
      {groupByDay(board.slots, board.timezone).map((day) => (
        <section key={day.key} className="space-y-2.5">
          <h3 className="px-1 font-display text-xs uppercase tracking-[0.16em] text-muted">{day.label}</h3>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {day.slots.map((slot) => (
              <SlotCard
                key={slot.id}
                board={board}
                slot={slot}
                interviews={interviews.filter((i) => i.slotId === slot.id)}
                rusheeById={rusheeById}
                people={people}
                run={run}
                editing={editing}
                setEditing={setEditing}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
