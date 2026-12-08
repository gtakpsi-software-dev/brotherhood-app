"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import Hero from "@/components/feedback/Hero";
import LiveGate from "@/components/rush/LiveGate";
import RusheePhoto from "@/components/rush/RusheePhoto";
import useVoteState from "@/components/rush/useVoteState";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const RUN_ONLY = { title: "Reveal results", description: "Only the vote runner can read out results." };
const SEALED = 409;
const stage = "rounded-[30px] border border-line bg-paper px-5 py-10 text-center sm:px-10";

function Result({ result, index, total }) {
  const name = `${result.rushee.firstName} ${result.rushee.lastName}`;
  return (
    <div className={stage}>
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">Result {index + 1} of {total}</p>
      <RusheePhoto key={result.rushee.id} rushee={result.rushee} eager className="mx-auto mt-5 aspect-[4/5] w-36 rounded-[26px] text-3xl sm:w-44" />
      <p className="mt-5 font-display text-3xl uppercase tracking-[0.08em] text-ink sm:text-5xl">{name}</p>
      <p className={`mt-3 font-display text-4xl uppercase tracking-[0.1em] sm:text-6xl ${result.passed ? "text-success" : "text-danger"}`}>
        {result.passed ? "Bid extended" : "No bid"}
      </p>
    </div>
  );
}

function InCloudStep({ data, vote, busy, act }) {
  const { inCloud } = data;
  const ballot = vote?.ballot?.kind === "inCloud" ? vote.ballot : null;
  let action;
  if (inCloud.status === "none") {
    action = inCloud.rushees.length ? (
      <Button size="lg" disabled={busy} onClick={() => act("inCloud")}>Motion seconded: place the In cloud in the pledge class</Button>
    ) : (
      <p className="text-muted">Nobody is in the In cloud.</p>
    );
  } else if (inCloud.status === "discussion") {
    action = (
      <div className="space-y-3">
        <p className="text-sm text-muted">Discussion. Open the vote when the chapter is ready.</p>
        <Button size="lg" disabled={busy || !ballot} onClick={() => act("openInCloud", ballot.id)}>Open vote</Button>
      </div>
    );
  } else if (inCloud.status === "open") {
    action = (
      <div className="space-y-4">
        <p className="font-display text-6xl tabular-nums text-navy">{ballot?.votesIn ?? 0}</p>
        <p className="text-sm text-muted">votes in</p>
        <Button size="lg" variant="gold" disabled={busy || !ballot} onClick={() => act("closeInCloud", ballot.id)}>Close vote</Button>
      </div>
    );
  } else {
    action = (
      <p className={`font-display text-4xl uppercase tracking-[0.1em] sm:text-5xl ${inCloud.passed ? "text-success" : "text-danger"}`}>
        {inCloud.passed ? "In cloud placed in the pledge class" : "In cloud not placed"}
      </p>
    );
  }
  return (
    <div className={`${stage} space-y-6`}>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">Last motion</p>
        <p className="mt-2 font-display text-2xl uppercase tracking-[0.08em] text-ink">In cloud · {inCloud.rushees.length}</p>
      </div>
      <ul className="mx-auto grid max-w-2xl grid-cols-3 gap-3 sm:grid-cols-5">
        {inCloud.rushees.map((r) => (
          <li key={r.id} className="min-w-0">
            <RusheePhoto rushee={r} className="aspect-[4/5] w-full rounded-[18px] text-lg" />
            <p className="mt-1 truncate text-sm text-ink">{r.firstName} {r.lastName}</p>
          </li>
        ))}
      </ul>
      {action}
    </div>
  );
}

function Summary({ data, busy, act }) {
  return (
    <div className={`${stage} space-y-5 text-left`}>
      <div className="text-center">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">Bid list</p>
        <p className="mt-2 font-display text-3xl uppercase tracking-[0.08em] text-ink">{data.bids.length} {data.bids.length === 1 ? "bid" : "bids"}</p>
      </div>
      {data.bids.length ? (
        <ul className="divide-y divide-line rounded-[22px] border border-line">
          {data.bids.map((b) => (
            <li key={b.id} className="flex items-center gap-3 px-4 py-2.5">
              <RusheePhoto rushee={b} className="h-10 w-10 rounded-full text-xs" />
              <span className="min-w-0 flex-1 truncate font-semibold text-ink">{b.firstName} {b.lastName}</span>
              <span className="text-xs text-muted">{b.via === "inCloud" ? "In cloud" : "Bid vote"}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-center text-muted">No bids this season.</p>
      )}
      {data.finalizedAt ? (
        <Notice tone="success">Saved. Every rushee now has an outcome: bid or no bid.</Notice>
      ) : (
        <div className="space-y-2 text-center">
          <Button size="lg" disabled={busy} onClick={() => act("finalize")}>Confirm and save outcomes</Button>
          <p className="text-xs text-muted">Marks these rushees as bid and everyone else as no bid.</p>
        </div>
      )}
    </div>
  );
}

function Reveal({ live }) {
  const vote = useVoteState();
  const [data, setData] = useState(null);
  const [sealed, setSealed] = useState(false);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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

  const inCloudStatus = vote.state?.ballot?.kind === "inCloud" ? vote.state.ballot.status : null;
  useEffect(() => {
    if (data && ["discussion", "open"].includes(data.inCloud.status) && data.inCloud.status !== inCloudStatus) load();
  }, [data, inCloudStatus, load]);

  const steps = data ? data.results.length + 2 : 0;
  const go = useCallback((delta) => setStep((s) => Math.min(Math.max(0, s + delta), Math.max(0, steps - 1))), [steps]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  const act = async (kind, id) => {
    setBusy(true);
    setError("");
    try {
      if (kind === "start") setData((await rushAPI.startReveal()).data.data);
      if (kind === "inCloud") {
        vote.apply((await rushAPI.startBallot({ kind: "inCloud" })).data.data);
        await load();
      }
      if (kind === "openInCloud") {
        vote.apply((await rushAPI.openBallot(id)).data.data);
        await load();
      }
      if (kind === "closeInCloud") {
        vote.apply((await rushAPI.closeBallot(id)).data.data);
        await load();
      }
      if (kind === "finalize") setData((await rushAPI.finalizeVote()).data.data);
      if (kind === "start") setSealed(false);
    } catch (err) {
      setError(errorMessage(err, "That didn't work. Try again."));
    } finally {
      setBusy(false);
    }
  };

  let body;
  if (sealed) {
    body = (
      <EmptyState
        title="Results are sealed"
        description="Start the reveal once every bid vote is done. After that, no more bid motions, and you'll step through each result one at a time."
        action={<Button disabled={busy} onClick={() => act("start")}>Start reveal</Button>}
      />
    );
  } else if (!data) body = error ? null : <Spinner />;
  else {
    const total = data.results.length;
    const view =
      step < total ? <Result result={data.results[step]} index={step} total={total} /> : step === total ? <InCloudStep data={data} vote={vote.state} busy={busy} act={act} /> : <Summary data={data} busy={busy} act={act} />;
    body = (
      <div className="space-y-4">
        {view}
        <div className="flex items-center justify-between gap-3">
          <Button variant="outline" disabled={step === 0} onClick={() => go(-1)}>
            <ChevronLeftIcon className="h-4 w-4" aria-hidden /> Back
          </Button>
          <p className="text-sm text-muted">{step + 1} / {steps}</p>
          <Button disabled={step >= steps - 1} onClick={() => go(1)}>
            Next <ChevronRightIcon className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <Hero eyebrow={`Rush · ${live.season.name}`} title="Reveal results" description="Read each result out loud, then the In cloud motion, then confirm the bid list." width="max-w-4xl">
        <Button href="/rush/vote/run" size="sm" variant="light">Back to the vote</Button>
      </Hero>
      <div className="mx-auto w-full max-w-4xl flex-1 space-y-4 px-4 py-5 sm:px-8">
        <Notice tone="error">{error}</Notice>
        {body}
      </div>
    </>
  );
}

export default function RevealPage() {
  return (
    <ProtectedRoute role="brother">
      <LiveGate permission="rush.vote.run" denied={RUN_ONLY}>{(live) => <Reveal live={live} />}</LiveGate>
    </ProtectedRoute>
  );
}
