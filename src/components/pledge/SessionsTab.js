"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { pledgeProgramAPI } from "@/lib/pledgeProgramApi";
import { errorMessage, formatDay } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import { Input, Label, Select } from "@/components/ui/Field";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";
import StatusChip from "./StatusChip";
import { KIND_LABEL, SESSION_STATUS, card } from "./programText";

function NewSession({ onClose, onSaved }) {
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("resume");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await pledgeProgramAPI.createSession({ title: title.trim(), kind });
      onSaved(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't create the session."));
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="New feedback session">
      <form onSubmit={save} className="space-y-4 p-5 sm:p-6">
        <div>
          <Label htmlFor="session-title">Title</Label>
          <Input id="session-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Midterm: resumes" disabled={busy} />
        </div>
        <div>
          <Label htmlFor="session-kind">Kind</Label>
          <Select id="session-kind" value={kind} onChange={(e) => setKind(e.target.value)} disabled={busy}>
            {Object.entries(KIND_LABEL).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </Select>
        </div>
        <p className="text-xs text-muted">Starts as a draft with every pledge and two sections, Done well and To improve. Add scribes and go live from the session page.</p>
        <Notice tone="error">{error}</Notice>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy || !title.trim()}>{busy ? "Creating…" : "Create"}</Button>
        </div>
      </form>
    </Modal>
  );
}

export default function SessionsTab() {
  const router = useRouter();
  const [sessions, setSessions] = useState(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    pledgeProgramAPI
      .sessions()
      .then(({ data }) => setSessions(data.data))
      .catch((err) => {
        setSessions([]);
        setError(errorMessage(err, "Couldn't load feedback sessions."));
      });
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-muted">Brothers discuss each pledge out loud while scribes type notes together. Afterwards you write or draft a summary per pledge and release it.</p>
        <Button size="sm" onClick={() => setCreating(true)}>New session</Button>
      </div>
      <Notice tone="error">{error}</Notice>
      {!sessions ? (
        <Spinner />
      ) : sessions.length ? (
        <ul className={`${card} divide-y divide-line overflow-hidden`}>
          {sessions.map((s) => (
            <li key={s.id}>
              <Link href={`/pledge-ed/sessions/${s.id}`} className="flex flex-col gap-2 px-4 py-4 hover:bg-mist/60 sm:flex-row sm:items-center sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-ink">{s.title}</p>
                  <p className="text-xs text-muted">{KIND_LABEL[s.kind]} · {formatDay(s.createdAt)}</p>
                </div>
                <p className="text-xs tabular-nums text-ink-soft">
                  {s.counts.notes}/{s.counts.pledges} with notes · {s.counts.summaries} summaries · {s.counts.released} released
                </p>
                <StatusChip map={SESSION_STATUS} status={s.status} />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No sessions yet" description="Create one for midterm resumes, mock interviews, presentations or cold calls." />
      )}
      {creating && <NewSession onClose={() => setCreating(false)} onSaved={(s) => router.push(`/pledge-ed/sessions/${s.id}?view=settings`)} />}
    </div>
  );
}
