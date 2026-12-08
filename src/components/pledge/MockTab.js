"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { pledgeProgramAPI } from "@/lib/pledgeProgramApi";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import { Input, Label } from "@/components/ui/Field";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";
import { card, chipClass, dueLabel, fromLocalInput, plural } from "./programText";

function NewRound({ onClose, onSaved }) {
  const [title, setTitle] = useState("Brother application");
  const [dueAt, setDueAt] = useState("");
  const [points, setPoints] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await pledgeProgramAPI.createRound({ title: title.trim(), dueAt: fromLocalInput(dueAt), points: points === "" ? null : Number(points) });
      onSaved(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't create the round."));
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="New mock interview round">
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
        <p className="text-xs text-muted">Brothers answer: interview type, 1–5 for preparation, communication, depth and overall, things done well, things to improve, and would you hire.</p>
        <Notice tone="error">{error}</Notice>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy || !title.trim()}>{busy ? "Creating…" : "Create"}</Button>
        </div>
      </form>
    </Modal>
  );
}

export default function MockTab() {
  const router = useRouter();
  const [rounds, setRounds] = useState(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    pledgeProgramAPI
      .rounds()
      .then(({ data }) => setRounds(data.data))
      .catch((err) => {
        setRounds([]);
        setError(errorMessage(err, "Couldn't load mock interviews."));
      });
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted">Pair each pledge with a brother, then track scheduling and feedback. Sending the feedback form marks an interview done.</p>
        <Button size="sm" onClick={() => setCreating(true)}>New round</Button>
      </div>
      <Notice tone="error">{error}</Notice>
      {!rounds ? (
        <Spinner />
      ) : rounds.length ? (
        <ul className={`${card} divide-y divide-line overflow-hidden`}>
          {rounds.map((r) => (
            <li key={r.id}>
              <Link href={`/pledge-ed/mock/${r.id}`} className="flex flex-col gap-2 px-4 py-4 hover:bg-mist/60 sm:flex-row sm:items-center sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-ink">{r.title}</p>
                  <p className="text-xs text-muted">{dueLabel(r.dueAt)} · {plural(r.counts.pairs, "pairing")}</p>
                </div>
                <p className="text-xs tabular-nums text-ink-soft">
                  {r.counts.done}/{r.counts.pairs} done · {r.counts.scheduled} scheduled · {r.counts.released} released
                </p>
                {r.counts.overdue > 0 && <span className={chipClass("danger")}>{r.counts.overdue} overdue</span>}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No rounds yet" description="Create a round for the brother application task, then add pairings one at a time or paste a list." />
      )}
      {creating && <NewRound onClose={() => setCreating(false)} onSaved={(r) => router.push(`/pledge-ed/mock/${r.id}`)} />}
    </div>
  );
}
