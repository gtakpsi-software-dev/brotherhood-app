"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeftIcon, LinkIcon, PaperClipIcon } from "@heroicons/react/24/outline";
import { pledgeProgramAPI } from "@/lib/pledgeProgramApi";
import { errorMessage, formatDeadline } from "@/lib/feedbackFormat";
import Brief from "@/components/pledge/Brief";
import FileLink from "@/components/pledge/FileLink";
import ProgramGate from "@/components/pledge/ProgramGate";
import StatusChip from "@/components/pledge/StatusChip";
import TaskEditor from "@/components/pledge/TaskEditor";
import { SUBMISSION_LABEL, TASK_STATUS, card, chipClass, dueLabel, heading, plural, sub } from "@/components/pledge/programText";
import Avatar from "@/components/ui/Avatar";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import { Textarea } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const AUDIENCE = { all: "Every pledge", selected: "Some pledges", groups: "Groups" };

function Who({ unit }) {
  const names = unit.members.map((m) => m.name).join(", ");
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="flex shrink-0 -space-x-2">
        {unit.members.slice(0, 3).map((m) => (
          <Avatar key={m.id} name={m.name} photoUrl={m.photoUrl} size="sm" className="ring-2 ring-paper" />
        ))}
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-ink">{unit.group ? unit.group.name : names}</p>
        {unit.group && <p className="truncate text-xs text-muted">{names}</p>}
      </div>
    </div>
  );
}

function Content({ s }) {
  return (
    <div className="space-y-2 text-sm">
      {s.link && (
        <a href={s.link} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 break-all text-navy underline underline-offset-4">
          <LinkIcon className="h-4 w-4 shrink-0" aria-hidden />
          {s.link}
        </a>
      )}
      {s.file && <FileLink file={s.file} />}
      {s.text && <p className="max-h-60 overflow-y-auto whitespace-pre-line rounded-2xl bg-mist p-3 text-ink">{s.text}</p>}
    </div>
  );
}

function ReviewCard({ s, onReviewed }) {
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const decide = async (decision) => {
    setBusy(true);
    setError("");
    try {
      await pledgeProgramAPI.review(s.id, decision, comment.trim());
      onReviewed();
    } catch (err) {
      setError(errorMessage(err, "Couldn't save that review."));
      setBusy(false);
    }
  };
  return (
    <li className="space-y-3 px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Who unit={s} />
        <span className="text-xs text-muted">
          {formatDeadline(s.submittedAt)}
          {s.late && <span className={`${chipClass("danger")} ml-2`}>Late</span>}
        </span>
      </div>
      <Content s={s} />
      {s.reviewComment && <p className="text-xs text-muted">Last returned with: {s.reviewComment}</p>}
      <Textarea aria-label="Comment for the pledge" rows={2} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Comment (needed to return it)" disabled={busy} />
      <Notice tone="error">{error}</Notice>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => decide("approve")} disabled={busy}>Approve</Button>
        <Button size="sm" variant="outline" onClick={() => decide("return")} disabled={busy || !comment.trim()}>Return</Button>
      </div>
    </li>
  );
}

function Reviewed({ s, onReviewed }) {
  const [busy, setBusy] = useState(false);
  const reopen = async () => {
    setBusy(true);
    try {
      await pledgeProgramAPI.review(s.id, "return", s.reviewComment || "Reopened by a pledge ed.");
      onReviewed();
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="space-y-2 px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Who unit={s} />
        <div className="flex items-center gap-2">
          {s.late && <span className={chipClass("danger")}>Late</span>}
          <StatusChip map={TASK_STATUS} status={s.status} />
        </div>
      </div>
      <Content s={s} />
      {s.reviewComment && <p className="text-xs text-muted">{s.reviewedBy ? `${s.reviewedBy.name}: ` : ""}{s.reviewComment}</p>}
      {s.status === "approved" && (
        <button type="button" onClick={reopen} disabled={busy} className="hit text-xs text-navy underline underline-offset-4">Return it instead</button>
      )}
    </li>
  );
}

function Attachment({ task, onTask }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (call) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await call();
      onTask(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't change the attachment."));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {task.attachment && <FileLink file={task.attachment} />}
        <label className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-navy px-4 text-xs uppercase tracking-[0.12em] text-navy hover:bg-navy hover:text-paper ${busy ? "pointer-events-none opacity-50" : ""}`}>
          <PaperClipIcon className="h-4 w-4" aria-hidden />
          {task.attachment ? "Replace file" : "Attach brief"}
          <input ref={input} type="file" accept="application/pdf,image/png,image/jpeg" className="sr-only" onChange={(e) => e.target.files?.[0] && run(() => pledgeProgramAPI.uploadAttachment(task.id, e.target.files[0]))} />
        </label>
        {task.attachment && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => pledgeProgramAPI.removeAttachment(task.id))}>Remove</Button>
        )}
      </div>
      <Notice tone="error">{error}</Notice>
    </div>
  );
}

function TaskReview() {
  const { id } = useParams();
  const router = useRouter();
  const params = useSearchParams();
  const [task, setTask] = useState(null);
  const [pledges, setPledges] = useState([]);
  const [editing, setEditing] = useState(params.get("edit") === "1");
  const [error, setError] = useState({ message: "", status: 0 });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data } = await pledgeProgramAPI.task(id);
      setTask(data.data);
    } catch (err) {
      setError({ message: errorMessage(err, "Couldn't load this task."), status: err.response?.status || 0 });
    }
  }, [id]);

  useEffect(() => {
    load();
    pledgeProgramAPI.people().then(({ data }) => setPledges(data.data.pledges)).catch(() => {});
  }, [load]);

  const act = async (call, after) => {
    setBusy(true);
    try {
      const { data } = await call();
      after(data.data);
    } catch (err) {
      setError({ message: errorMessage(err, "Couldn't do that."), status: 0 });
    } finally {
      setBusy(false);
    }
  };

  if (!task) {
    if (error.status === 404) return <div className="mx-auto w-full max-w-xl flex-1 px-5 py-12"><EmptyState title="Task not found" action={<Button href="/pledge-ed?tab=tasks" variant="outline">Tasks</Button>} /></div>;
    return error.message ? <div className="mx-auto w-full max-w-xl flex-1 px-5 py-12"><Notice tone="error">{error.message}</Notice></div> : <Spinner className="flex-1" />;
  }

  const queue = task.submissions.filter((s) => s.status === "submitted");
  const reviewed = task.submissions.filter((s) => s.status !== "submitted");
  const { counts } = task;
  return (
    <div className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-4 pb-12 pt-3 sm:px-8 sm:pt-6">
      <Link href="/pledge-ed?tab=tasks" className="hit -ml-1 inline-flex min-h-10 items-center gap-1 text-sm text-ink-soft">
        <ChevronLeftIcon className="h-4 w-4" aria-hidden />
        Tasks
      </Link>
      <Notice tone="error">{error.message}</Notice>
      <section className={`${card} space-y-4 p-4 sm:p-6`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold leading-tight text-ink sm:text-2xl">{task.title}</h1>
            <p className="mt-1 text-sm text-muted">
              {dueLabel(task.dueAt)} · {SUBMISSION_LABEL[task.submission]} · {AUDIENCE[task.audience]}
              {task.groupSubmission && ", one hand-in each"}
              {task.points ? ` · ${plural(task.points, "point")}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setEditing(true)} disabled={busy}>Edit</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(() => pledgeProgramAPI.duplicateTask(task.id), (copy) => router.push(`/pledge-ed/tasks/${copy.id}?edit=1`))}>Duplicate</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(() => pledgeProgramAPI.archiveTask(task.id, !task.archived), () => load())}>{task.archived ? "Unarchive" : "Archive"}</Button>
          </div>
        </div>
        {task.archived && <Notice>Archived. Pledges don&apos;t see this task.</Notice>}
        <Brief text={task.brief} className="max-h-48 overflow-y-auto" />
        {task.links.length > 0 && (
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {task.links.map((l) => (
              <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer" className="text-sm text-navy underline underline-offset-4">{l.label || l.url}</a></li>
            ))}
          </ul>
        )}
        <Attachment task={task} onTask={() => load()} />
        <dl className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {[
            ["Assigned", counts.assigned, "text-ink"],
            ["Handed in", counts.submitted, "text-gold-deep"],
            ["Done", counts.approved, "text-success"],
            ["Returned", counts.returned, "text-danger"],
            ["Missing", counts.missing, "text-danger"],
            ["Late", counts.late, "text-ink-soft"],
          ].map(([label, value, tone]) => (
            <div key={label} className="rounded-2xl bg-mist px-3 py-2">
              <dd className={`font-display text-xl leading-none ${tone}`}>{value}</dd>
              <dt className="mt-1 text-xs text-muted">{label}</dt>
            </div>
          ))}
        </dl>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]">
        <section className={`${card} overflow-hidden`}>
          <h2 className={`${heading} border-b border-line px-4 py-4 sm:px-5`}>To review · {queue.length}</h2>
          {queue.length ? (
            <ul className="divide-y divide-line">{queue.map((s) => <ReviewCard key={`${s.id}-${s.submittedAt}`} s={s} onReviewed={load} />)}</ul>
          ) : (
            <p className="px-5 py-6 text-sm text-muted">{task.submission === "none" ? "Check-off tasks don't need review. Pledges mark them done." : "Nothing waiting. New hand-ins land here, oldest first."}</p>
          )}
          {reviewed.length > 0 && (
            <>
              <p className={`${sub} border-y border-line bg-mist/60 px-4 py-2 sm:px-5`}>Reviewed · {reviewed.length}</p>
              <ul className="divide-y divide-line">{reviewed.map((s) => <Reviewed key={`${s.id}-${s.status}`} s={s} onReviewed={load} />)}</ul>
            </>
          )}
        </section>
        <section className={`${card} overflow-hidden`}>
          <h2 className={`${heading} border-b border-line px-4 py-4 sm:px-5`}>Not handed in · {task.waiting.length}</h2>
          {task.waiting.length ? (
            <ul className="divide-y divide-line">
              {task.waiting.map((u) => (
                <li key={u.key} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <Who unit={u} />
                  <StatusChip map={TASK_STATUS} status={u.status} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-6 text-sm text-muted">Everyone has handed this in.</p>
          )}
        </section>
      </div>
      {editing && (
        <TaskEditor
          task={task}
          pledges={pledges}
          onClose={() => {
            setEditing(false);
            router.replace(`/pledge-ed/tasks/${task.id}`, { scroll: false });
          }}
          onSaved={() => {
            setEditing(false);
            router.replace(`/pledge-ed/tasks/${task.id}`, { scroll: false });
            load();
          }}
        />
      )}
    </div>
  );
}

export default function TaskReviewPage() {
  return (
    <ProgramGate need="manage">
      {() => (
        <Suspense fallback={<Spinner />}>
          <TaskReview />
        </Suspense>
      )}
    </ProgramGate>
  );
}
