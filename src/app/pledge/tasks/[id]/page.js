"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronLeftIcon, LinkIcon, PaperClipIcon } from "@heroicons/react/24/outline";
import { pledgeProgramAPI } from "@/lib/pledgeProgramApi";
import { errorMessage, formatDeadline } from "@/lib/feedbackFormat";
import Brief from "@/components/pledge/Brief";
import FileLink from "@/components/pledge/FileLink";
import ProgramGate from "@/components/pledge/ProgramGate";
import StatusChip from "@/components/pledge/StatusChip";
import { SUBMISSION_LABEL, TASK_STATUS, card, dueLabel, heading, plural, sub } from "@/components/pledge/programText";
import Avatar from "@/components/ui/Avatar";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import { Input, Label, Textarea } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPT = "application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg";

function Mine({ mine }) {
  if (!mine) return null;
  return (
    <div className="space-y-2 rounded-2xl bg-mist p-3 text-sm">
      <p className="text-xs text-muted">
        Handed in {formatDeadline(mine.submittedAt)}
        {mine.late && <span className="text-danger"> · late</span>}
      </p>
      {mine.link && (
        <a href={mine.link} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 break-all text-navy underline underline-offset-4">
          <LinkIcon className="h-4 w-4 shrink-0" aria-hidden />
          {mine.link}
        </a>
      )}
      {mine.file && <FileLink file={mine.file} />}
      {mine.text && <p className="whitespace-pre-line text-ink">{mine.text}</p>}
    </div>
  );
}

function HandIn({ task, onSaved }) {
  const [link, setLink] = useState(task.mine?.link || "");
  const [text, setText] = useState(task.mine?.text || "");
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef(null);
  const kind = task.submission;
  const wants = (k) => kind === k || kind === "any";

  const pick = (e) => {
    const next = e.target.files?.[0] || null;
    setError(next && next.size > MAX_BYTES ? "Files must be 5 MB or smaller." : "");
    setFile(next && next.size <= MAX_BYTES ? next : null);
  };

  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await pledgeProgramAPI.submit(task.id, { link: wants("link") ? link.trim() : "", text: wants("text") ? text.trim() : "", file: wants("file") ? file : null });
      setFile(null);
      if (input.current) input.current.value = "";
      onSaved(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't hand this in."));
    } finally {
      setBusy(false);
    }
  };

  if (kind === "none") {
    return (
      <div className="space-y-3">
        <Notice tone="error">{error}</Notice>
        <Button onClick={send} disabled={busy} className="w-full sm:w-auto">{busy ? "Saving…" : "Mark done"}</Button>
      </div>
    );
  }

  const ready = (wants("link") && link.trim()) || (wants("text") && text.trim()) || (wants("file") && (file || task.mine?.file));
  return (
    <form onSubmit={send} className="space-y-4">
      {wants("link") && (
        <div>
          <Label htmlFor="hand-link" hint="https:// only">Link</Label>
          <Input id="hand-link" type="url" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://docs.google.com/…" disabled={busy} />
        </div>
      )}
      {wants("file") && (
        <div>
          <Label htmlFor="hand-file" hint="PDF, PNG or JPEG · 5 MB">File</Label>
          <label htmlFor="hand-file" className="flex min-h-12 cursor-pointer items-center gap-2 rounded-2xl border border-dashed border-line bg-paper px-4 py-3 text-sm text-ink-soft hover:border-navy">
            <PaperClipIcon className="h-5 w-5 shrink-0 text-navy" aria-hidden />
            <span className="min-w-0 truncate">{file ? file.name : task.mine?.file ? "Replace your file" : "Choose a file"}</span>
          </label>
          <input ref={input} id="hand-file" type="file" accept={ACCEPT} onChange={pick} disabled={busy} className="sr-only" />
        </div>
      )}
      {wants("text") && (
        <div>
          <Label htmlFor="hand-text" hint={`${text.length} / 4000`}>Written answer</Label>
          <Textarea id="hand-text" rows={6} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} disabled={busy} />
        </div>
      )}
      <Notice tone="error">{error}</Notice>
      <Button type="submit" disabled={busy || !ready} className="w-full sm:w-auto">
        {busy ? "Sending…" : task.mine ? "Hand in again" : "Hand in"}
      </Button>
    </form>
  );
}

function TaskPage() {
  const { id } = useParams();
  const [task, setTask] = useState(null);
  const [error, setError] = useState({ message: "", status: 0 });
  const [saved, setSaved] = useState("");

  useEffect(() => {
    pledgeProgramAPI
      .task(id)
      .then(({ data }) => setTask(data.data))
      .catch((err) => setError({ message: errorMessage(err, "Couldn't load this task."), status: err.response?.status || 0 }));
  }, [id]);

  if (!task) {
    if (error.status === 404) {
      return <div className="mx-auto w-full max-w-xl flex-1 px-5 py-12"><EmptyState title="Task not found" description={error.message} action={<Button href="/pledge" variant="outline">Your tasks</Button>} /></div>;
    }
    return error.message ? <div className="mx-auto w-full max-w-xl flex-1 px-5 py-12"><Notice tone="error">{error.message}</Notice></div> : <Spinner className="flex-1" />;
  }

  const locked = task.mine?.status === "approved";
  return (
    <div className="mx-auto w-full max-w-2xl flex-1 space-y-4 px-4 pb-12 pt-3 sm:px-8 sm:pt-6">
      <Link href="/pledge" className="hit -ml-1 inline-flex min-h-10 items-center gap-1 text-sm text-ink-soft">
        <ChevronLeftIcon className="h-4 w-4" aria-hidden />
        Your pledge program
      </Link>
      <section className={`${card} space-y-4 p-4 sm:p-6`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold leading-tight text-ink">{task.title}</h1>
            <p className="mt-1 text-sm text-muted">
              {dueLabel(task.dueAt)}
              {task.points ? ` · ${plural(task.points, "point")}` : ""}
            </p>
          </div>
          <StatusChip map={TASK_STATUS} status={task.status} />
        </div>
        {task.group && (
          <div className="rounded-2xl border border-line bg-mist/60 p-3">
            <p className={sub}>{task.group.name}</p>
            {task.group.members.length > 0 ? (
              <ul className="mt-2 flex flex-wrap gap-2">
                {task.group.members.map((m) => (
                  <li key={m.id} className="inline-flex items-center gap-2 rounded-full bg-paper py-1 pl-1 pr-3 text-sm text-ink">
                    <Avatar name={m.name} photoUrl={m.photoUrl} size="xs" />
                    {m.name}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-muted">Just you in this group.</p>
            )}
            {task.groupSubmission && <p className="mt-2 text-xs text-muted">One hand-in for the whole group. Anyone in it can hand in or update it.</p>}
          </div>
        )}
        <Brief text={task.brief} />
        {(task.attachment || task.links.length > 0) && (
          <div className="flex flex-col gap-2">
            {task.attachment && <FileLink file={task.attachment} />}
            {task.links.map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 break-all text-sm text-navy underline underline-offset-4">
                <LinkIcon className="h-4 w-4 shrink-0" aria-hidden />
                {l.label || l.url}
              </a>
            ))}
          </div>
        )}
      </section>

      <section className={`${card} space-y-4 p-4 sm:p-6`}>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className={heading}>{locked ? "Done" : "Hand in"}</h2>
          <span className="text-xs text-muted">{SUBMISSION_LABEL[task.submission]}</span>
        </div>
        {task.mine?.status === "returned" && task.mine.reviewComment && (
          <div className="rounded-2xl border border-danger/20 bg-danger/5 p-3 text-sm">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-danger">Returned</p>
            <p className="mt-1 whitespace-pre-line text-ink">{task.mine.reviewComment}</p>
          </div>
        )}
        {locked && task.mine.reviewComment && <p className="text-sm text-ink-soft">{task.mine.reviewComment}</p>}
        {task.submission !== "none" && <Mine mine={task.mine} />}
        {saved && <Notice tone="success">{saved}</Notice>}
        {locked ? (
          <p className="text-sm text-success">{task.submission === "none" ? "Marked done." : "Approved by pledge eds."}</p>
        ) : (
          <HandIn
            key={task.mine?.submittedAt || "new"}
            task={task}
            onSaved={(next) => {
              setTask(next);
              setSaved(next.mine?.status === "approved" ? "Marked done." : "Handed in. Pledge eds will review it.");
            }}
          />
        )}
      </section>
    </div>
  );
}

export default function PledgeTaskPage() {
  return <ProgramGate need="pledge">{() => <TaskPage />}</ProgramGate>;
}
