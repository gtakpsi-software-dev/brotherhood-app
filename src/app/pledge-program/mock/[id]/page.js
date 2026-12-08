"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronLeftIcon } from "@heroicons/react/24/outline";
import { pledgeProgramAPI } from "@/lib/pledgeProgramApi";
import { errorMessage, formatDeadline } from "@/lib/feedbackFormat";
import ChoiceGroup from "@/components/feedback/ChoiceGroup";
import ScoreButtons from "@/components/feedback/score/ScoreButtons";
import ProgramGate from "@/components/pledge/ProgramGate";
import StatusChip from "@/components/pledge/StatusChip";
import { PAIR_STATUS, card, dueLabel, heading } from "@/components/pledge/programText";
import Avatar from "@/components/ui/Avatar";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import { Textarea } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const YES_NO = [
  { value: true, label: "Yes" },
  { value: false, label: "No" },
];

function Question({ q, value, onChange, disabled }) {
  const id = `q-${q.key}`;
  const label = (
    <p id={`${id}-label`} className="text-[0.95rem] font-semibold text-ink">
      {q.label}
      {!q.required && <span className="ml-1 text-xs font-normal text-muted">optional</span>}
    </p>
  );
  if (q.type === "rating") {
    return <div className="space-y-2">{label}<ScoreButtons labelId={`${id}-label`} value={value ?? null} onChange={onChange} /></div>;
  }
  if (q.type === "choice") {
    return <div className="space-y-2">{label}<ChoiceGroup labelId={`${id}-label`} options={q.options.map((o) => ({ value: o, label: o }))} value={value} onChange={onChange} /></div>;
  }
  if (q.type === "yesno") {
    return <div className="space-y-2">{label}<ChoiceGroup labelId={`${id}-label`} options={YES_NO} value={value} onChange={onChange} /></div>;
  }
  return (
    <div className="space-y-2">
      <label htmlFor={id}>{label}</label>
      <Textarea id={id} rows={4} maxLength={4000} value={value || ""} onChange={(e) => onChange(e.target.value)} disabled={disabled} />
    </div>
  );
}

function MockForm() {
  const { id } = useParams();
  const [pair, setPair] = useState(null);
  const [answers, setAnswers] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState({ message: "", status: 0 });
  const [notice, setNotice] = useState("");

  useEffect(() => {
    pledgeProgramAPI
      .pair(id)
      .then(({ data }) => {
        setPair(data.data);
        setAnswers(data.data.answers || {});
      })
      .catch((err) => setError({ message: errorMessage(err, "Couldn't load this mock interview."), status: err.response?.status || 0 }));
  }, [id]);

  const run = async (call, success) => {
    setBusy(true);
    setError({ message: "", status: 0 });
    setNotice("");
    try {
      const { data } = await call();
      setPair(data.data);
      setNotice(success);
    } catch (err) {
      setError({ message: errorMessage(err, "Couldn't save that."), status: 0 });
    } finally {
      setBusy(false);
    }
  };

  if (!pair) {
    if (error.status === 403 || error.status === 404) {
      return <div className="mx-auto w-full max-w-xl flex-1 px-5 py-12"><EmptyState title="Not your mock interview" description={error.message} action={<Button href="/pledge-program" variant="outline">Your mock interviews</Button>} /></div>;
    }
    return error.message ? <div className="mx-auto w-full max-w-xl flex-1 px-5 py-12"><Notice tone="error">{error.message}</Notice></div> : <Spinner className="flex-1" />;
  }

  const missing = pair.round.questions.filter((q) => q.required && (answers[q.key] === undefined || answers[q.key] === null || answers[q.key] === ""));
  const submit = (e) => {
    e.preventDefault();
    run(() => pledgeProgramAPI.sendFeedback(pair.id, answers), pair.submittedAt ? "Feedback updated." : `Feedback sent. Pledge eds will release it to ${pair.pledge.name.split(" ")[0]}.`);
  };

  return (
    <div className="mx-auto w-full max-w-2xl flex-1 space-y-4 px-4 pb-12 pt-3 sm:px-8 sm:pt-6">
      <Link href="/pledge-program" className="hit -ml-1 inline-flex min-h-10 items-center gap-1 text-sm text-ink-soft">
        <ChevronLeftIcon className="h-4 w-4" aria-hidden />
        Your mock interviews
      </Link>
      <section className={`${card} space-y-4 p-4 sm:p-6`}>
        <div className="flex items-start gap-4">
          <Avatar name={pair.pledge.name} photoUrl={pair.pledge.photoUrl} size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold leading-tight text-ink">{pair.pledge.name}</h1>
            <p className="mt-0.5 text-sm text-ink-soft">{pair.round.title}</p>
            <p className="text-xs text-muted">{dueLabel(pair.round.dueAt)}</p>
          </div>
          <StatusChip map={PAIR_STATUS} status={pair.status} />
        </div>
        {pair.notes && <p className="rounded-2xl bg-mist px-3 py-2 text-sm text-ink-soft">{pair.notes}</p>}
        {pair.status !== "done" && (
          <div className="flex flex-wrap gap-2">
            {pair.status === "assigned" ? (
              <Button size="sm" variant="outline" disabled={busy} onClick={() => run(() => pledgeProgramAPI.pairStatus(pair.id, "scheduled"), "Marked scheduled.")}>Mark scheduled</Button>
            ) : (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => pledgeProgramAPI.pairStatus(pair.id, "assigned"), "Marked not scheduled.")}>Not scheduled yet</Button>
            )}
          </div>
        )}
      </section>

      <form onSubmit={submit} className={`${card} space-y-6 p-4 sm:p-6`}>
        <div>
          <h2 className={heading}>Feedback</h2>
          <p className="mt-1 text-sm text-muted">
            {pair.locked
              ? "Pledge eds released this to the pledge, so it can't change."
              : "Sending it marks the interview done. The pledge sees it, with your name, once pledge eds release it."}
          </p>
          {pair.submittedAt && <p className="mt-1 text-xs text-muted">Sent {formatDeadline(pair.submittedAt)}</p>}
        </div>
        <fieldset disabled={busy || pair.locked} className="space-y-6">
          {pair.round.questions.map((q) => (
            <Question key={q.key} q={q} value={answers[q.key]} disabled={busy || pair.locked} onChange={(v) => setAnswers((a) => ({ ...a, [q.key]: v }))} />
          ))}
        </fieldset>
        <Notice tone="error">{error.message}</Notice>
        {notice && <Notice tone="success">{notice}</Notice>}
        {!pair.locked && (
          <Button type="submit" disabled={busy || missing.length > 0} className="w-full sm:w-auto">
            {busy ? "Sending…" : pair.submittedAt ? "Update feedback" : "Send feedback"}
          </Button>
        )}
      </form>
    </div>
  );
}

export default function MockFormPage() {
  return <ProgramGate need="brother">{() => <MockForm />}</ProgramGate>;
}
