"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { pledgeProgramAPI } from "@/lib/pledgeProgramApi";
import { errorMessage, formatDay } from "@/lib/feedbackFormat";
import Hero from "@/components/feedback/Hero";
import Brief from "@/components/pledge/Brief";
import MockAnswers from "@/components/pledge/MockAnswers";
import ProgramGate from "@/components/pledge/ProgramGate";
import StatusChip from "@/components/pledge/StatusChip";
import TaskRow from "@/components/pledge/TaskRow";
import { KIND_LABEL, PAIR_STATUS, card, dueLabel, heading, sub } from "@/components/pledge/programText";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const BUCKETS = [
  { key: "overdue", label: "Overdue" },
  { key: "week", label: "This week" },
  { key: "later", label: "Later" },
  { key: "done", label: "Done" },
];

function Section({ title, action, children }) {
  return (
    <section className={`${card} overflow-hidden`}>
      <div className="flex items-baseline justify-between gap-3 border-b border-line px-4 py-4 sm:px-5">
        <h2 className={heading}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function Due({ tasks }) {
  const [showDone, setShowDone] = useState(false);
  if (!tasks.length) return <p className="px-5 py-6 text-sm text-muted">No tasks yet. Pledge eds post them here.</p>;
  return BUCKETS.map((bucket) => {
    const rows = tasks.filter((t) => t.bucket === bucket.key);
    if (!rows.length) return null;
    const hidden = bucket.key === "done" && !showDone;
    return (
      <div key={bucket.key} className="border-b border-line last:border-b-0">
        <div className="flex items-center justify-between bg-mist/60 px-4 py-2 sm:px-5">
          <p className={`${sub} ${bucket.key === "overdue" ? "text-danger" : ""}`}>
            {bucket.label} · {rows.length}
          </p>
          {bucket.key === "done" && (
            <button type="button" onClick={() => setShowDone((v) => !v)} className="hit text-xs text-navy underline underline-offset-4">
              {showDone ? "Hide" : "Show"}
            </button>
          )}
        </div>
        {!hidden && <ul className="divide-y divide-line">{rows.map((t) => <TaskRow key={t.id} task={t} />)}</ul>}
      </div>
    );
  });
}

function Mock({ pairs }) {
  if (!pairs.length) return <p className="px-5 py-6 text-sm text-muted">You&apos;ll see your mock interview pairing here once pledge eds set it.</p>;
  return (
    <ul className="divide-y divide-line">
      {pairs.map((p) => (
        <li key={p.id} className="space-y-3 px-4 py-4 sm:px-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[0.95rem] font-medium text-ink">{p.round.title}</p>
              <p className="mt-0.5 text-sm text-ink-soft">With {p.brother.name}</p>
              <p className="mt-0.5 text-xs text-muted">{dueLabel(p.round.dueAt)}</p>
            </div>
            <StatusChip map={PAIR_STATUS} status={p.status} />
          </div>
          {p.feedback ? (
            <MockAnswers items={p.feedback} />
          ) : (
            p.status === "done" && <p className="rounded-2xl bg-mist px-3 py-2 text-xs text-muted">Feedback is in. Pledge eds will release it soon.</p>
          )}
        </li>
      ))}
    </ul>
  );
}

function Feedback({ items }) {
  if (!items.length) return <p className="px-5 py-6 text-sm text-muted">Feedback from resume reviews, presentations and other sessions shows up here once pledge eds release it.</p>;
  return (
    <ul className="divide-y divide-line">
      {items.map((f) => (
        <li key={f.id} className="space-y-3 px-4 py-4 sm:px-5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="min-w-0 text-[0.95rem] font-medium text-ink">{f.title}</p>
            <span className="shrink-0 text-xs text-muted">
              {KIND_LABEL[f.kind]} · {formatDay(f.releasedAt)}
            </span>
          </div>
          {f.summary && <Brief text={f.summary} className="text-sm" />}
          {f.notes?.length > 0 && (
            <div className="space-y-3 rounded-2xl bg-mist p-3">
              <p className={sub}>Full notes</p>
              {f.notes.map((n) => (
                <div key={n.label}>
                  <p className="text-xs font-semibold text-ink-soft">{n.label}</p>
                  <p className="mt-0.5 whitespace-pre-line text-sm leading-relaxed text-ink">{n.value}</p>
                </div>
              ))}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

function PledgeProgram() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    pledgeProgramAPI
      .me()
      .then(({ data: res }) => setData(res.data))
      .catch((err) => {
        setData({ tasks: [], mock: [], feedback: [] });
        setError(errorMessage(err, "Couldn't load your pledge program."));
      });
  }, []);

  const open = data?.tasks.filter((t) => t.bucket !== "done").length || 0;
  return (
    <>
      <Hero eyebrow={`Pledge program${data?.term ? ` · ${data.term.label}` : ""}`} title="Your pledge program" description="Your tasks, mock interviews and feedback from pledge eds, in one place." width="max-w-5xl" />
      <div className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-4 py-4 sm:px-8 sm:py-8">
        <Notice tone="error">{error}</Notice>
        {!data ? (
          <Spinner />
        ) : (
          <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
            <div className="space-y-5">
              <Section title={open ? `What's due · ${open}` : "What's due"}>
                <Due tasks={data.tasks} />
              </Section>
              <Section title="Feedback">
                <Feedback items={data.feedback} />
              </Section>
            </div>
            <div className="space-y-5">
              <Section title="Mock interview">
                <Mock pairs={data.mock} />
              </Section>
              <Section title="1:1s" action={<Link href="/my-one-on-ones" className="hit text-xs uppercase tracking-[0.16em] text-navy underline-offset-4 hover:underline">My 1:1s &rarr;</Link>}>
                <p className="px-4 py-4 text-sm text-muted sm:px-5">Weekly 1:1 progress, averages and summaries live on My 1:1s.</p>
              </Section>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

export default function PledgeProgramPage() {
  return <ProgramGate need="pledge">{() => <PledgeProgram />}</ProgramGate>;
}
