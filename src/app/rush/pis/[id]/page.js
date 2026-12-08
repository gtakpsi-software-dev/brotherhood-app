"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronLeftIcon, ClockIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import LiveGate from "@/components/rush/LiveGate";
import PisChoice from "@/components/rush/PisChoice";
import PisVerdict from "@/components/rush/PisVerdict";
import RusheePhoto from "@/components/rush/RusheePhoto";
import SharedText from "@/components/rush/SharedText";
import { PIS_STATUS, slotWhen } from "@/components/rush/pisText";
import { fullName, timeIn } from "@/components/rush/rushFormat";
import usePoll from "@/components/rush/usePoll";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const POLL_MS = 1000;
const panel = "rounded-[28px] border border-line bg-paper p-4 sm:p-5";
const heading = "font-display text-sm uppercase tracking-[0.18em] text-ink";
const QUESTION_LABEL = "text-[0.95rem] font-semibold leading-snug text-ink";

function useInterview(id) {
  const [doc, setDoc] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState({ message: "", status: 0 });
  const rev = useRef(undefined);
  const skew = useRef(0);
  const busy = useRef(false);

  const apply = useCallback((next) => {
    rev.current = next.rev;
    skew.current = new Date(next.now).getTime() - Date.now();
    setNow(Date.now() + skew.current);
    setDoc(next);
  }, []);

  const poll = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const { data } = await rushAPI.pisInterview(id, rev.current);
      if (data.data.unchanged) {
        skew.current = new Date(data.data.now).getTime() - Date.now();
        setNow(Date.now() + skew.current);
      } else apply(data.data);
      setError({ message: "", status: 0 });
    } catch (err) {
      setError({ message: errorMessage(err, "Lost connection. Retrying..."), status: err.response?.status || 0 });
    } finally {
      busy.current = false;
    }
  }, [id, apply]);

  useEffect(() => {
    poll();
  }, [poll]);
  usePoll(poll, POLL_MS, error.status !== 403 && error.status !== 404);

  return { doc, now, error, apply };
}

const withWhom = (interviewers) => {
  const others = interviewers.filter((i) => !i.me).map((i) => i.name);
  const names = interviewers.some((i) => i.me) ? ["you", ...others] : others;
  if (!names.length) return "No interviewers yet";
  return `With ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]}`;
};

function Header({ doc, season }) {
  const { rushee } = doc;
  const status = PIS_STATUS[doc.status] || PIS_STATUS.scheduled;
  const facts = rushee ? [rushee.pronouns, rushee.major, rushee.classYear].filter(Boolean).join(" · ") : "";
  const pill = `shrink-0 rounded-full border px-2.5 py-0.5 text-xs ${status.className}`;
  return (
    <section className={`${panel} space-y-3`}>
      <div className="flex items-start gap-4">
        {rushee && <RusheePhoto rushee={rushee} eager className="h-24 w-20 rounded-[20px] text-xl" />}
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold leading-tight text-ink">{rushee ? fullName(rushee) : "Withdrawn rushee"}</h1>
          {facts && <p className="mt-0.5 text-sm text-muted">{facts}</p>}
          <span className={`mt-2 hidden lg:inline-flex ${pill}`}>{status.label}</span>
          <p className="mt-2 text-sm text-ink-soft">{slotWhen(doc, season.timezone)}</p>
          {doc.locationText && <p className="text-sm text-ink-soft">{doc.locationText}</p>}
        </div>
        <span className={`lg:hidden ${pill}`}>{status.label}</span>
      </div>
      <p className="text-xs text-muted">{withWhom(doc.interviewers)}</p>
    </section>
  );
}

function Questions({ doc, now, season, apply }) {
  const fixed = doc.questions.filter((q) => q.kind === "fixed");
  const drawn = doc.questions.filter((q) => q.kind === "bucket");
  const pick = (key) => (next) => next.questions?.find((q) => q.key === key);
  const api = (key) => ({
    take: () => rushAPI.pisTakeLease(doc.id, key),
    drop: () => rushAPI.pisDropLease(doc.id, key),
    save: (body) => rushAPI.pisSaveAnswer(doc.id, key, body),
  });
  const render = (q) =>
    q.type === "mc" ? (
      <PisChoice key={q.key} question={q} save={api(q.key).save} onDoc={apply} pick={pick(q.key)} />
    ) : (
      <SharedText
        key={q.key}
        id={`pis-${q.key}`}
        label={q.text}
        hint={q.bucket}
        labelClassName={QUESTION_LABEL}
        section={q}
        now={now}
        api={api(q.key)}
        pick={pick(q.key)}
        onDoc={apply}
        rows={3}
        autoGrow
        placeholder="Tap to take notes. One person types in an answer at a time."
      />
    );

  return (
    <section className={`${panel} space-y-5`}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={heading}>Questions</h2>
        <span className="text-xs text-muted">Shared · live</span>
      </div>
      {fixed.map(render)}
      {doc.revealed ? (
        drawn.map(render)
      ) : (
        <div className="flex items-center gap-3 rounded-2xl border border-gold/40 bg-gold-soft/60 px-4 py-3 text-sm text-ink-soft">
          <ClockIcon className="h-5 w-5 shrink-0 text-gold-deep" aria-hidden />
          <p>The rest of the questions appear at {timeIn(season, doc.revealAt)}.</p>
        </div>
      )}
    </section>
  );
}

function AllVerdicts({ verdict }) {
  if (!verdict.all.length) return <p className="text-sm text-muted">No verdicts yet.</p>;
  return (
    <ul className="space-y-3">
      {verdict.all.map((v) => (
        <li key={v.by.id} className="space-y-1 rounded-2xl border border-line bg-mist/50 p-3">
          <p className="text-sm font-semibold text-ink">{v.by.name}</p>
          {verdict.questions.map((q) => (
            <p key={q.id} className="text-sm text-ink-soft">
              <span className="text-muted">{q.text} </span>
              {v.answers[q.id] || "—"}
            </p>
          ))}
        </li>
      ))}
    </ul>
  );
}

function StatusBar({ doc, season, apply }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = async (status) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await rushAPI.pisStatus(doc.id, status);
      apply(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't save that."));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className={`${panel} space-y-3`}>
      {doc.status === "scheduled" ? (
        <div className="flex flex-col gap-2 sm:flex-row lg:flex-col">
          <Button onClick={() => set("completed")} disabled={busy} className="w-full sm:w-auto lg:w-full">Mark complete</Button>
          <Button variant="outline" onClick={() => set("noShow")} disabled={busy} className="w-full sm:w-auto lg:w-full">No-show</Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-ink-soft">
            {doc.status === "completed" ? "Marked complete" : "Marked no-show"}
            {doc.completedBy && ` by ${doc.completedBy.name}`}
            {doc.completedAt && ` at ${timeIn(season, doc.completedAt)}`}.
          </p>
          <Button size="sm" variant="ghost" onClick={() => set("scheduled")} disabled={busy}>Undo</Button>
        </div>
      )}
      <Notice tone="error">{error}</Notice>
    </section>
  );
}

function Interview({ live }) {
  const { id } = useParams();
  const { season } = live;
  const { doc, now, error, apply } = useInterview(id);

  if (!doc) {
    if (error.status === 403 || error.status === 404) {
      return (
        <div className="mx-auto w-full max-w-xl flex-1 px-5 py-12">
          <EmptyState title={error.status === 404 ? "Interview not found" : "Not your interview"} description={error.message} action={<Button href="/rush/pis" variant="outline">Back to PIS</Button>} />
        </div>
      );
    }
    return error.message ? <div className="mx-auto w-full max-w-xl flex-1 px-5 py-12"><Notice tone="error">{error.message}</Notice></div> : <Spinner className="flex-1" />;
  }

  return (
    <div className="mx-auto w-full max-w-2xl flex-1 space-y-4 px-4 pb-12 pt-3 sm:px-8 sm:pt-6 lg:max-w-7xl">
      <Link href="/rush/pis" className="hit -ml-1 inline-flex min-h-10 items-center gap-1 text-sm text-ink-soft">
        <ChevronLeftIcon className="h-4 w-4" aria-hidden />
        Back to PIS
      </Link>
      <Notice tone="error">{error.message}</Notice>
      <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className="contents lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:block lg:max-h-[calc(100dvh-var(--header-h)-3rem)] lg:space-y-4 lg:overflow-y-auto lg:overscroll-contain">
          <div className="order-1">
            <Header doc={doc} season={season} />
          </div>
          {doc.isInterviewer && (
            <section className={`order-3 ${panel} space-y-4`}>
              <div>
                <h2 className={heading}>Your verdict</h2>
                <p className="mt-1 text-xs text-muted">Only you, the PIS chair and bid committee see this.</p>
              </div>
              <PisVerdict key={doc.id} interviewId={doc.id} questions={doc.verdict.questions} initial={doc.verdict.mine || {}} onDoc={apply} />
            </section>
          )}
          <div className="order-5">
            <StatusBar doc={doc} season={season} apply={apply} />
          </div>
        </div>
        <div className="contents lg:block lg:space-y-4">
          <div className="order-2">
            <Questions doc={doc} now={now} season={season} apply={apply} />
          </div>
          {doc.canManage && (
            <section className={`order-4 ${panel} space-y-3`}>
              <h2 className={heading}>Verdicts</h2>
              <AllVerdicts verdict={doc.verdict} />
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

export default function PisInterviewPage() {
  return (
    <ProtectedRoute role="brother">
      <LiveGate>{(live) => <Interview live={live} />}</LiveGate>
    </ProtectedRoute>
  );
}
