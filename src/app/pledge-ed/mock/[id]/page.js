"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ChevronDownIcon, ChevronLeftIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { pledgeProgramAPI } from "@/lib/pledgeProgramApi";
import { errorMessage, formatDeadline } from "@/lib/feedbackFormat";
import MockAnswers from "@/components/pledge/MockAnswers";
import ProgramGate from "@/components/pledge/ProgramGate";
import StatusChip from "@/components/pledge/StatusChip";
import { PAIR_STATUS, card, chipClass, dueLabel, fromLocalInput, heading, plural, sub, toLocalInput } from "@/components/pledge/programText";
import Avatar from "@/components/ui/Avatar";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import { Input, Label, Select, Textarea } from "@/components/ui/Field";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

function Person({ person }) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar name={person.name} photoUrl={person.photoUrl} size="xs" />
      <span className="truncate">{person.name}</span>
    </span>
  );
}

function RoundModal({ round, onClose, onSaved }) {
  const [title, setTitle] = useState(round.title);
  const [dueAt, setDueAt] = useState(toLocalInput(round.dueAt));
  const [points, setPoints] = useState(round.points ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await pledgeProgramAPI.updateRound(round.id, { title: title.trim(), dueAt: fromLocalInput(dueAt), points: points === "" ? null : Number(points) });
      onSaved();
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the round."));
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="Edit round">
      <form onSubmit={save} className="space-y-4 p-5 sm:p-6">
        <div>
          <Label htmlFor="round-title">Title</Label>
          <Input id="round-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} disabled={busy} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="round-due">Feedback due</Label>
            <Input id="round-due" type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} disabled={busy} />
          </div>
          <div>
            <Label htmlFor="round-points" hint="Optional">Points</Label>
            <Input id="round-points" type="number" min={0} step={1} value={points} onChange={(e) => setPoints(e.target.value)} disabled={busy} />
          </div>
        </div>
        <Notice tone="error">{error}</Notice>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy || !title.trim()}>{busy ? "Saving…" : "Save"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function BulkModal({ roundId, onClose, onSaved }) {
  const [text, setText] = useState("");
  const [preview, setPreview] = useState(null);
  const [dropped, setDropped] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (call) => {
    setBusy(true);
    setError("");
    try {
      await call();
    } catch (err) {
      setError(errorMessage(err, "Couldn't match those lines."));
    } finally {
      setBusy(false);
    }
  };
  const match = () =>
    run(async () => {
      const { data } = await pledgeProgramAPI.matchPairs(roundId, text);
      setPreview(data.data);
      setDropped([]);
    });
  const keep = preview ? preview.pairs.filter((p) => !dropped.includes(p.line)) : [];
  const save = () =>
    run(async () => {
      const { data } = await pledgeProgramAPI.addPairs(roundId, keep.map((p) => ({ pledgeId: p.pledge.id, brotherId: p.brother.id, notes: p.notes })));
      onSaved(`Saved ${plural(data.data.saved, "pairing")}${data.data.skipped ? `, kept ${data.data.skipped} that already have feedback` : ""}.`);
    });

  return (
    <Modal open onClose={onClose} title="Paste pairings" size="wide">
      <div className="space-y-5 p-5 sm:p-6">
        <Notice tone="error">{error}</Notice>
        {!preview ? (
          <>
            <div>
              <Label htmlFor="pairs-text" hint="One per line">Pledge, brother, optional notes</Label>
              <Textarea id="pairs-text" rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Pledge Name, Brother Name, Consulting\nPledge Name; Brother Name\nPledge Name - Brother Name"} disabled={busy} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
              <Button onClick={match} disabled={busy || !text.trim()}>{busy ? "Matching…" : "Match names"}</Button>
            </div>
          </>
        ) : (
          <>
            <section>
              <p className={sub}>Matched · {keep.length}</p>
              <ul className="mt-2 divide-y divide-line overflow-hidden rounded-2xl border border-line">
                {preview.pairs.map((p) => {
                  const off = dropped.includes(p.line);
                  return (
                    <li key={p.line} className={`flex items-center gap-3 px-4 py-2.5 text-sm ${off ? "opacity-40" : ""}`}>
                      <span className="min-w-0 flex-1 truncate text-ink">
                        {p.pledge.name} <span className="text-muted">with</span> {p.brother.name}
                        {p.notes && <span className="text-muted"> · {p.notes}</span>}
                      </span>
                      {p.existing && <span className={chipClass("gold")}>Replaces</span>}
                      <button type="button" onClick={() => setDropped((d) => (off ? d.filter((l) => l !== p.line) : [...d, p.line]))} className="hit text-xs text-navy underline underline-offset-4">
                        {off ? "Keep" : "Skip"}
                      </button>
                    </li>
                  );
                })}
                {!preview.pairs.length && <li className="px-4 py-3 text-sm text-muted">Nothing matched.</li>}
              </ul>
            </section>
            {preview.problems.length > 0 && (
              <section>
                <p className={`${sub} text-danger`}>Not matched · {preview.problems.length}</p>
                <p className="mt-1 text-xs text-muted">Fix these lines and match again, or add them one at a time.</p>
                <ul className="mt-2 divide-y divide-line overflow-hidden rounded-2xl border border-danger/20 bg-danger/5">
                  {preview.problems.map((p) => (
                    <li key={p.line} className="px-4 py-2.5 text-sm">
                      <p className="text-ink">{p.line}</p>
                      <p className="text-xs text-danger">{p.reason}</p>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={() => setPreview(null)} disabled={busy}>Back</Button>
              <Button onClick={save} disabled={busy || !keep.length}>{busy ? "Saving…" : `Save ${plural(keep.length, "pairing")}`}</Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

function AddPair({ roundId, unpaired, brothers, onSaved }) {
  const [pledgeId, setPledgeId] = useState("");
  const [brotherId, setBrotherId] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await pledgeProgramAPI.addPair(roundId, { pledgeId, brotherId, notes: notes.trim() });
      setPledgeId("");
      setNotes("");
      onSaved(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't add that pairing."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={add} className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-[1fr_1fr_1.2fr_auto]">
        <Select aria-label="Pledge" value={pledgeId} onChange={(e) => setPledgeId(e.target.value)} disabled={busy}>
          <option value="">{unpaired.length ? "Pledge…" : "Every pledge is paired"}</option>
          {unpaired.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </Select>
        <Select aria-label="Brother" value={brotherId} onChange={(e) => setBrotherId(e.target.value)} disabled={busy}>
          <option value="">Brother…</option>
          {brothers.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </Select>
        <Input aria-label="Industry or notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="Industry or the pledge's request" disabled={busy} />
        <Button type="submit" disabled={busy || !pledgeId || !brotherId}>Add</Button>
      </div>
      <Notice tone="error">{error}</Notice>
    </form>
  );
}

function PairRow({ pair, questions, brothers, open, onToggle, onTracker }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (call) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await call();
      onTracker(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't save that."));
    } finally {
      setBusy(false);
    }
  };
  const status = pair.overdue ? "overdue" : pair.status;
  return (
    <>
      <tr className="align-middle">
        <td className="border-b border-line px-4 py-3"><Person person={pair.pledge} /></td>
        <td className="border-b border-line px-3 py-3">
          {pair.answers ? (
            <Person person={pair.brother} />
          ) : (
            <Select aria-label={`Brother for ${pair.pledge.name}`} value={pair.brother.id} disabled={busy} onChange={(e) => run(() => pledgeProgramAPI.updatePair(pair.id, { brotherId: e.target.value }))} className="min-w-44">
              {!brothers.some((b) => b.id === pair.brother.id) && <option value={pair.brother.id}>{pair.brother.name}</option>}
              {brothers.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </Select>
          )}
        </td>
        <td className="max-w-52 truncate border-b border-line px-3 py-3 text-sm text-ink-soft" title={pair.notes}>{pair.notes || <span className="text-muted">—</span>}</td>
        <td className="border-b border-line px-3 py-3"><StatusChip map={PAIR_STATUS} status={status} /></td>
        <td className="border-b border-line px-3 py-3 text-sm">
          {pair.answers ? (
            <button type="button" onClick={onToggle} className="hit inline-flex items-center gap-1 text-navy">
              {pair.releasedAt ? "Released" : "Read"}
              <ChevronDownIcon className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
            </button>
          ) : (
            <span className="text-muted">Waiting</span>
          )}
        </td>
        <td className="border-b border-line px-3 py-3 text-right">
          {!pair.answers && (
            <button type="button" disabled={busy} onClick={() => run(() => pledgeProgramAPI.deletePair(pair.id))} className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-mist" aria-label={`Remove pairing for ${pair.pledge.name}`}>
              <XMarkIcon className="h-4 w-4" aria-hidden />
            </button>
          )}
        </td>
      </tr>
      {(open || error) && (
        <tr>
          <td colSpan={6} className="border-b border-line bg-mist/40 px-4 py-4">
            <Notice tone="error">{error}</Notice>
            {open && pair.answers && (
              <FeedbackPanel pair={pair} questions={questions} busy={busy} onRelease={(released) => run(() => pledgeProgramAPI.releasePair(pair.id, released))} />
            )}
          </td>
        </tr>
      )}
    </>
  );
}

function FeedbackPanel({ pair, questions, busy, onRelease }) {
  return (
    <div className="space-y-4">
      <MockAnswers items={questions.map((q) => ({ ...q, value: pair.answers[q.key] }))} />
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-xs text-muted">
          Sent by {pair.brother.name} {formatDeadline(pair.submittedAt)}
          {pair.releasedAt && ` · released ${formatDeadline(pair.releasedAt)}`}
        </p>
        <Button size="sm" variant={pair.releasedAt ? "ghost" : "primary"} disabled={busy} onClick={() => onRelease(!pair.releasedAt)}>
          {pair.releasedAt ? "Hide from pledge" : "Release to pledge"}
        </Button>
      </div>
    </div>
  );
}

function Tracker() {
  const { id } = useParams();
  const router = useRouter();
  const [data, setData] = useState(null);
  const [brothers, setBrothers] = useState([]);
  const [open, setOpen] = useState(null);
  const [modal, setModal] = useState(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState({ message: "", status: 0 });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data: res } = await pledgeProgramAPI.round(id);
      setData(res.data);
    } catch (err) {
      setError({ message: errorMessage(err, "Couldn't load this round."), status: err.response?.status || 0 });
    }
  }, [id]);

  useEffect(() => {
    load();
    pledgeProgramAPI.people().then(({ data: res }) => setBrothers(res.data.brothers)).catch(() => {});
  }, [load]);

  if (!data) {
    if (error.status === 404) return <div className="mx-auto w-full max-w-xl flex-1 px-5 py-12"><EmptyState title="Round not found" action={<Button href="/pledge-ed?tab=mock" variant="outline">Mock interviews</Button>} /></div>;
    return error.message ? <div className="mx-auto w-full max-w-xl flex-1 px-5 py-12"><Notice tone="error">{error.message}</Notice></div> : <Spinner className="flex-1" />;
  }

  const { round, counts, pairs, unpaired } = data;
  const toRelease = pairs.filter((p) => p.answers && !p.releasedAt).length;
  const releaseAll = async () => {
    setBusy(true);
    try {
      const { data: res } = await pledgeProgramAPI.releaseRound(round.id);
      setData(res.data.tracker);
      setNotice(`Released ${plural(res.data.released, "feedback form")}.`);
    } catch (err) {
      setError({ message: errorMessage(err, "Couldn't release feedback."), status: 0 });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await pledgeProgramAPI.deleteRound(round.id);
      router.push("/pledge-ed?tab=mock");
    } catch (err) {
      setError({ message: errorMessage(err, "Couldn't delete this round."), status: 0 });
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 pb-12 pt-3 sm:px-8 sm:pt-6">
      <Link href="/pledge-ed?tab=mock" className="hit -ml-1 inline-flex min-h-10 items-center gap-1 text-sm text-ink-soft">
        <ChevronLeftIcon className="h-4 w-4" aria-hidden />
        Mock interviews
      </Link>
      <section className={`${card} space-y-4 p-4 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">{round.title}</h1>
            <p className="mt-1 text-sm text-muted">
              {dueLabel(round.dueAt)}
              {round.points ? ` · ${plural(round.points, "point")} each` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={releaseAll} disabled={busy || !toRelease}>Release {toRelease || ""} done</Button>
            <Button size="sm" variant="outline" onClick={() => setModal("bulk")}>Paste pairings</Button>
            <Button size="sm" variant="ghost" onClick={() => setModal("edit")}>Edit</Button>
            {!pairs.some((p) => p.answers) && <Button size="sm" variant="ghost" onClick={remove} disabled={busy}>Delete</Button>}
          </div>
        </div>
        <dl className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {[
            ["Pairings", counts.pairs, "text-ink"],
            ["Assigned", counts.assigned, "text-ink-soft"],
            ["Scheduled", counts.scheduled, "text-gold-deep"],
            ["Done", counts.done, "text-success"],
            ["Overdue", counts.overdue, "text-danger"],
            ["Released", counts.released, "text-navy"],
          ].map(([label, value, tone]) => (
            <div key={label} className="rounded-2xl bg-mist px-3 py-2">
              <dd className={`font-display text-xl leading-none ${tone}`}>{value}</dd>
              <dt className="mt-1 text-xs text-muted">{label}</dt>
            </div>
          ))}
        </dl>
        <AddPair roundId={round.id} unpaired={unpaired} brothers={brothers} onSaved={setData} />
      </section>
      {notice && <Notice tone="success">{notice}</Notice>}
      <Notice tone="error">{error.message}</Notice>

      <div className="grid items-start gap-5 xl:grid-cols-[1fr_18rem]">
        <section className={`${card} overflow-hidden`}>
          <h2 className={`${heading} border-b border-line px-4 py-4 sm:px-5`}>Pairings</h2>
          {pairs.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[46rem] border-separate border-spacing-0 text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-[0.14em] text-ink-soft">
                    <th className="border-b border-line px-4 py-2 font-semibold">Pledge</th>
                    <th className="border-b border-line px-3 py-2 font-semibold">Brother</th>
                    <th className="border-b border-line px-3 py-2 font-semibold">Notes</th>
                    <th className="border-b border-line px-3 py-2 font-semibold">Status</th>
                    <th className="border-b border-line px-3 py-2 font-semibold">Feedback</th>
                    <th className="border-b border-line px-3 py-2" aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {pairs.map((p) => (
                    <PairRow key={p.id} pair={p} questions={round.formQuestions} brothers={brothers} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} onTracker={setData} />
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-5 py-6 text-sm text-muted">No pairings yet. Add them above or paste a list.</p>
          )}
        </section>
        <div className="space-y-5">
          <section className={`${card} overflow-hidden`}>
            <h2 className={`${heading} border-b border-line px-4 py-4`}>By brother</h2>
            {data.brothers.length ? (
              <ul className="divide-y divide-line">
                {data.brothers.map((b) => (
                  <li key={b.brother.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                    <Person person={b.brother} />
                    <span className="shrink-0 tabular-nums text-ink-soft">{b.done}/{b.assigned}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-4 text-sm text-muted">No brothers yet.</p>
            )}
          </section>
          <section className={`${card} overflow-hidden`}>
            <h2 className={`${heading} border-b border-line px-4 py-4`}>Not paired · {unpaired.length}</h2>
            {unpaired.length ? (
              <ul className="divide-y divide-line">
                {unpaired.map((p) => (
                  <li key={p.id} className="px-4 py-2.5 text-sm"><Person person={p} /></li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-4 text-sm text-muted">Every pledge has a brother.</p>
            )}
          </section>
        </div>
      </div>
      {modal === "edit" && <RoundModal round={round} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
      {modal === "bulk" && <BulkModal roundId={round.id} onClose={() => setModal(null)} onSaved={(message) => { setModal(null); setNotice(message); load(); }} />}
    </div>
  );
}

export default function MockTrackerPage() {
  return <ProgramGate need="manage">{() => <Tracker />}</ProgramGate>;
}
