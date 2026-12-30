"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon, EyeIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import Hero from "@/components/feedback/Hero";
import LiveGate from "@/components/rush/LiveGate";
import RusheePhoto from "@/components/rush/RusheePhoto";
import useVoteState from "@/components/rush/useVoteState";
import { bidResult, fullName, inCloudResult, inCloudSettled, inCloudState, pledgeClassTitle, plural } from "@/components/rush/revealText";
import { votesLabel } from "@/components/rush/voteText";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const RUN_ONLY = { title: "Reveal results", description: "Only the vote runner can read out results." };
const SEALED = 409;
const card = "rounded-[30px] border border-line bg-paper px-5 py-6 sm:px-8 sm:py-8";
const eyebrow = "text-xs font-semibold uppercase tracking-[0.2em] text-muted";

const stepsOf = (data) => [
  ...data.results.map((r) => ({ kind: "bid", label: fullName(r.rushee), result: r })),
  { kind: "inCloud", label: `In cloud · ${data.inCloud.rushees.length}` },
  { kind: "pledgeClass", label: "Pledge class" },
];

const showBlocker = (step, data) => {
  if (step.kind === "inCloud") {
    if (data.inCloud.status === "none" && !data.inCloud.rushees.length) return "Nothing to show for this step. Press Next.";
    if (!inCloudSettled(data.inCloud)) return "Close the In cloud vote first.";
  }
  if (step.kind === "pledgeClass" && !inCloudSettled(data.inCloud)) return "Finish the In cloud vote first.";
  return null;
};

function OnScreen({ shown }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${shown ? "bg-gold-soft text-gold-deep" : "bg-mist text-muted"}`}>
      <EyeIcon className="h-3.5 w-3.5" aria-hidden />
      {shown ? "Result showing on the projector" : "Result hidden on the projector"}
    </span>
  );
}

function StepHeader({ title, shown, index, total }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className={eyebrow}>
        {title} · {index + 1} of {total}
      </p>
      <OnScreen shown={shown} />
    </div>
  );
}

function BidCard({ result, cursor }) {
  return (
    <div className={card}>
      <StepHeader title="Bid vote" shown={cursor.shown} index={cursor.step} total={cursor.total} />
      <div className="mt-5 flex items-center gap-5 sm:gap-8">
        <RusheePhoto key={result.rushee.id} rushee={result.rushee} eager className="aspect-[4/5] w-24 shrink-0 rounded-[22px] text-2xl sm:w-36" />
        <div className="min-w-0">
          <p className="break-words font-display text-2xl uppercase leading-tight tracking-[0.06em] text-ink sm:text-4xl">{fullName(result.rushee)}</p>
          <p className={`mt-3 font-display text-xl uppercase tracking-[0.1em] sm:text-3xl ${result.passed ? "text-gold-deep" : "text-muted"}`}>{bidResult(result.passed)}</p>
          <p className="mt-1 text-xs text-muted">{cursor.shown ? "The room can see this." : "Only you can see this until you show it."}</p>
        </div>
      </div>
    </div>
  );
}

function InCloudCard({ data, vote, busy, act }) {
  const { inCloud, cursor } = data;
  const ballot = vote?.ballot?.kind === "inCloud" ? vote.ballot : null;
  let action = null;
  if (inCloud.status === "none") {
    action = inCloud.rushees.length ? (
      <Button size="lg" className="w-full sm:w-auto" disabled={busy} onClick={() => act("inCloud")}>
        Motion seconded: start the vote
      </Button>
    ) : (
      <p className="text-muted">Nobody is left in the In cloud, so there&apos;s no vote here. The pledge class is everyone with a bid.</p>
    );
  } else if (inCloud.status === "discussion") {
    action = (
      <Button size="lg" className="w-full sm:w-auto" disabled={busy || !ballot} onClick={() => act("openInCloud", ballot.id)}>
        Open vote
      </Button>
    );
  } else if (inCloud.status === "open") {
    action = (
      <div className="flex flex-wrap items-center gap-4">
        <p className="font-display text-5xl tabular-nums text-navy">{ballot?.votesIn ?? 0}</p>
        <p className="text-sm text-muted">{votesLabel(ballot?.votesIn ?? 0, vote?.headcount)}</p>
        <Button size="lg" variant="gold" className="w-full sm:ml-auto sm:w-auto" disabled={busy || !ballot} onClick={() => act("closeInCloud", ballot.id)}>
          Close vote
        </Button>
      </div>
    );
  } else {
    action = (
      <div className="space-y-3">
        <p className={`font-display text-2xl uppercase tracking-[0.1em] sm:text-3xl ${inCloud.passed ? "text-gold-deep" : "text-muted"}`}>{inCloudResult(inCloud.passed)}</p>
        {!inCloud.passed && !data.finalizedAt && (
          <Button variant="outline" disabled={busy} onClick={() => act("inCloud")}>
            Vote again
          </Button>
        )}
      </div>
    );
  }
  return (
    <div className={`${card} space-y-5`}>
      <StepHeader title="In cloud" shown={cursor.shown} index={cursor.step} total={cursor.total} />
      <div>
        <p className="font-display text-2xl uppercase tracking-[0.08em] text-ink">In cloud · {plural(inCloud.rushees.length, "rushee")}</p>
        <p className="mt-1 text-sm text-muted">Motion to place the In cloud into the pledge class. {inCloud.status !== "none" && inCloudState(inCloud.status, ballot, vote?.headcount)}.</p>
      </div>
      {inCloud.rushees.length > 0 && (
        <ul className="grid grid-cols-4 gap-2.5 sm:grid-cols-6">
          {inCloud.rushees.map((r) => (
            <li key={r.id} className="min-w-0">
              <RusheePhoto rushee={r} className="aspect-[4/5] w-full rounded-[16px] text-base" />
              <p className="mt-1 truncate text-xs text-ink">{fullName(r)}</p>
            </li>
          ))}
        </ul>
      )}
      {action}
    </div>
  );
}

function Joining({ title, people }) {
  if (!people.length) return null;
  return (
    <div className="space-y-2">
      <p className={eyebrow}>
        {title} · {people.length}
      </p>
      <ul className="divide-y divide-line rounded-[22px] border border-line sm:columns-2 sm:gap-0 sm:divide-y-0">
        {people.map((b) => (
          <li key={b.id} className="flex break-inside-avoid items-center gap-3 px-4 py-2.5">
            <RusheePhoto rushee={b} className="h-10 w-10 rounded-full text-xs" />
            <span className="min-w-0 flex-1 truncate font-semibold text-ink">{fullName(b)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PledgeClassCard({ data, live, busy, act }) {
  const { bids, inCloud, cursor } = data;
  const settled = inCloudSettled(inCloud);
  return (
    <div className={`${card} space-y-5`}>
      <StepHeader title="Pledge class" shown={cursor.shown} index={cursor.step} total={cursor.total} />
      <div>
        <p className="font-display text-2xl uppercase tracking-[0.08em] text-ink sm:text-3xl">{pledgeClassTitle(live.season.name)}</p>
        <p className="mt-1 text-sm text-muted">{plural(bids.length, "new pledge")}</p>
      </div>
      {!settled && (
        <Notice>
          The In cloud hasn&apos;t been voted in yet, so {inCloud.rushees.length === 1 ? "its rushee isn't" : `its ${inCloud.rushees.length} rushees aren't`} on this list. Go back one step to vote.
        </Notice>
      )}
      {bids.length ? (
        <>
          <Joining title="In cloud" people={bids.filter((b) => b.via === "inCloud")} />
          <Joining title="Bid vote" people={bids.filter((b) => b.via !== "inCloud")} />
        </>
      ) : (
        <p className="text-muted">No bids this season.</p>
      )}
      {data.finalizedAt ? (
        <Notice tone="success">Saved. Every rushee now has an outcome: bid or no bid.</Notice>
      ) : (
        <div className="space-y-2 border-t border-line pt-5">
          <Button size="lg" variant="outline" className="w-full sm:w-auto" disabled={busy || !settled} onClick={() => act("finalize")}>
            Confirm and save outcomes
          </Button>
          <p className="text-xs text-muted">Marks these rushees as bid and everyone else as no bid.</p>
        </div>
      )}
    </div>
  );
}

function Controls({ cursor, blocker, busy, move }) {
  const last = cursor.step >= cursor.total - 1;
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1fr_1.4fr_1fr]">
        <Button variant="outline" size="lg" className="order-2 min-h-16 sm:order-1" disabled={busy || cursor.step === 0} onClick={() => move({ action: "back" })}>
          <ChevronLeftIcon className="h-5 w-5" aria-hidden /> Back
        </Button>
        <Button
          variant="gold"
          size="lg"
          className="order-1 col-span-2 min-h-16 sm:order-2 sm:col-span-1"
          disabled={busy || cursor.shown || Boolean(blocker)}
          onClick={() => move({ action: "show" })}
        >
          <EyeIcon className="h-5 w-5" aria-hidden /> {cursor.shown ? "Showing" : "Show result"}
        </Button>
        <Button size="lg" className="order-3 min-h-16" disabled={busy || last} onClick={() => move({ action: "next" })}>
          Next <ChevronRightIcon className="h-5 w-5" aria-hidden />
        </Button>
      </div>
      <p className="text-center text-xs text-muted">{blocker && !cursor.shown ? (
          blocker
        ) : (
          <>
            <span className="hidden sm:inline">Arrow keys move between steps. </span>Next hides the result again until you show it.
          </>
        )}</p>
    </div>
  );
}

function StepList({ steps, cursor, busy, move }) {
  return (
    <nav aria-label="Steps" className="rounded-[26px] border border-line bg-paper p-2">
      <p className={`${eyebrow} px-3 pb-1 pt-2`}>Steps</p>
      <ol className="max-h-[60vh] space-y-0.5 overflow-y-auto lg:max-h-[calc(100dvh-14rem)]">
        {steps.map((s, i) => {
          const current = i === cursor.step;
          return (
            <li key={`${s.kind}-${i}`}>
              <button
                type="button"
                disabled={busy}
                aria-current={current ? "step" : undefined}
                onClick={() => move({ action: "jump", step: i })}
                className={`flex w-full items-center gap-3 rounded-[16px] px-3 py-2 text-left text-sm transition-colors disabled:opacity-60 ${current ? "bg-navy text-paper" : "text-ink hover:bg-mist"}`}
              >
                <span className={`w-6 shrink-0 text-right tabular-nums ${current ? "text-gold-light" : "text-muted"}`}>{i + 1}</span>
                <span className="min-w-0 flex-1 truncate">{s.label}</span>
                {s.result && <span className={`shrink-0 text-xs ${current ? "text-paper/70" : s.result.passed ? "text-gold-deep" : "text-muted"}`}>{s.result.passed ? "Bid" : "No bid"}</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function Reveal({ live }) {
  const vote = useVoteState();
  const [data, setData] = useState(null);
  const [sealed, setSealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cursorKey = useRef("");

  const load = useCallback(async () => {
    try {
      const { data: res } = await rushAPI.voteReveal();
      setData(res.data);
      setSealed(false);
    } catch (err) {
      if (err.response?.status === SEALED) setSealed(true);
      else setError(errorMessage(err, "Couldn't load results."));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    cursorKey.current = data ? `${data.cursor.step}:${data.cursor.shown}` : "";
  }, [data]);

  const screen = vote.state?.reveal;
  const screenKey = screen ? `${screen.step}:${screen.shown}` : "";
  useEffect(() => {
    if (screenKey && cursorKey.current && screenKey !== cursorKey.current) load();
  }, [screenKey, load]);

  const inCloudStatus = vote.state?.ballot?.kind === "inCloud" ? vote.state.ballot.status : null;
  useEffect(() => {
    if (data && ["discussion", "open"].includes(data.inCloud.status) && data.inCloud.status !== inCloudStatus) load();
  }, [data, inCloudStatus, load]);

  const run = useCallback(
    async (task) => {
      setBusy(true);
      setError("");
      try {
        await task();
      } catch (err) {
        setError(errorMessage(err, "That didn't work. Try again."));
        await load();
      } finally {
        setBusy(false);
      }
    },
    [load]
  );

  const move = useCallback(
    (body) =>
      run(async () => {
        setData((await rushAPI.revealCursor(body)).data.data);
      }),
    [run]
  );

  const act = (kind, id) =>
    run(async () => {
      if (kind === "start") {
        setData((await rushAPI.startReveal()).data.data);
        setSealed(false);
      }
      if (kind === "inCloud") vote.apply((await rushAPI.startBallot({ kind: "inCloud" })).data.data);
      if (kind === "openInCloud") vote.apply((await rushAPI.openBallot(id)).data.data);
      if (kind === "closeInCloud") vote.apply((await rushAPI.closeBallot(id)).data.data);
      if (["inCloud", "openInCloud", "closeInCloud"].includes(kind)) await load();
      if (kind === "finalize") setData((await rushAPI.finalizeVote()).data.data);
    });

  const cursor = data?.cursor;
  useEffect(() => {
    if (!cursor) return undefined;
    const onKey = (e) => {
      if (busy || e.target.closest?.("input, textarea, select")) return;
      if (e.key === "ArrowRight" && cursor.step < cursor.total - 1) move({ action: "next" });
      if (e.key === "ArrowLeft" && cursor.step > 0) move({ action: "back" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cursor, busy, move]);

  let body;
  if (sealed) {
    body = (
      <EmptyState
        title="Results are sealed"
        description="Start the reveal once every bid vote is done. After that, no more bid motions, and you'll step through each result one at a time."
        action={
          <Button disabled={busy} onClick={() => act("start")}>
            Start reveal
          </Button>
        }
      />
    );
  } else if (!data) body = error ? null : <Spinner />;
  else {
    const steps = stepsOf(data);
    const step = steps[cursor.step];
    let view;
    if (step.kind === "bid") view = <BidCard result={step.result} cursor={cursor} />;
    else if (step.kind === "inCloud") view = <InCloudCard data={data} vote={vote.state} busy={busy} act={act} />;
    else view = <PledgeClassCard data={data} live={live} busy={busy} act={act} />;
    body = (
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="space-y-4">
          {view}
          <Controls cursor={cursor} blocker={showBlocker(step, data)} busy={busy} move={move} />
        </div>
        <div className="lg:sticky lg:top-4">
          <StepList steps={steps} cursor={cursor} busy={busy} move={move} />
        </div>
      </div>
    );
  }

  return (
    <>
      <Hero eyebrow={`Rush · ${live.season.name}`} title="Reveal results" description="Show each result on the projector one at a time, then the In cloud motion, then the pledge class." width="max-w-5xl">
        <div className="flex flex-wrap gap-2">
          <Button href="/rush/vote/present" target="_blank" rel="noopener" size="sm" variant="light">
            Open presenter view
          </Button>
          <Button href="/rush/vote/run" size="sm" variant="light">
            Back to the vote
          </Button>
        </div>
      </Hero>
      <div className="mx-auto w-full max-w-5xl flex-1 space-y-4 px-4 py-5 sm:px-8">
        <Notice tone="error">{error}</Notice>
        {body}
      </div>
    </>
  );
}

export default function RevealPage() {
  return (
    <ProtectedRoute role="brother">
      <LiveGate permission="rush.vote.run" denied={RUN_ONLY}>
        {(live) => <Reveal live={live} />}
      </LiveGate>
    </ProtectedRoute>
  );
}
