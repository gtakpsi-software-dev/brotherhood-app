"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import Hero from "@/components/feedback/Hero";
import Headcount from "@/components/rush/Headcount";
import LiveGate from "@/components/rush/LiveGate";
import RunFloor from "@/components/rush/RunFloor";
import RunQueue from "@/components/rush/RunQueue";
import useVoteState from "@/components/rush/useVoteState";
import Button from "@/components/ui/Button";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const RUN_ONLY = { title: "Run the vote", description: "Only the VPO or EVP runs the bid vote. Your voting screen is at Rush, Vote." };

const storageKey = (seasonId) => `rush-vote-passed:${seasonId}`;

const readPassed = (seasonId) => {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(storageKey(seasonId)) || "[]"));
  } catch {
    return new Set();
  }
};

const writePassed = (seasonId, passed) => {
  try {
    sessionStorage.setItem(storageKey(seasonId), JSON.stringify([...passed]));
  } catch {}
};

function useQueue(boardVersion) {
  const [queue, setQueue] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await rushAPI.voteQueue();
      setQueue(data.data);
      setError("");
    } catch (err) {
      setError(errorMessage(err, "Couldn't load the queue."));
    }
  }, []);

  useEffect(() => {
    if (boardVersion !== undefined) load();
  }, [boardVersion, load]);

  return { queue, error };
}

function Runner({ live }) {
  const seasonId = live.season.id;
  const { state, error, skew, apply } = useVoteState();
  const { queue, error: queueError } = useQueue(state?.boardVersion);
  const [passed, setPassed] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => setPassed(readPassed(seasonId)), [seasonId]);

  const pass = (card) => {
    if (!card) return;
    setPassed((current) => {
      const next = new Set(current).add(`${card.id}:${card.column}`);
      writePassed(seasonId, next);
      return next;
    });
  };

  const order = useMemo(() => (queue ? queue.columns.flatMap((c) => c.cards) : []), [queue]);
  const next = order.find((c) => c.id !== state?.floor?.id && !passed.has(`${c.id}:${c.column}`)) || null;

  const act = async (kind, arg) => {
    if (busy) return;
    setBusy(true);
    setNotice("");
    const ballotId = state.ballot?.id;
    const calls = {
      floor: () => rushAPI.voteFloor(arg),
      mid: () => rushAPI.voteMid(arg),
      bid: () => rushAPI.startBallot({ kind: "bid", rusheeId: arg }),
      open: () => rushAPI.openBallot(ballotId),
      timer: () => rushAPI.voteTimer(ballotId, arg),
      close: () => rushAPI.closeBallot(ballotId),
      skip: () => rushAPI.voteSkip(),
    };
    try {
      const { data } = await calls[kind]();
      if (kind === "mid" || kind === "skip") pass(state.floor);
      apply(data.data);
    } catch (err) {
      setNotice(errorMessage(err, "That didn't work. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const pick = (card) => {
    if (card.id === state?.floor?.id) return;
    act("floor", card.id);
  };

  const locked = Boolean(state?.ballot);

  return (
    <>
      <Hero eyebrow={`Rush · ${live.season.name}`} title="Run the bid vote" description="In cloud, then Mid, then Out. Nobody sees results until the reveal." width="max-w-6xl">
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button href="/rush/vote/present" target="_blank" rel="noopener" size="sm" variant="light">Open presenter view</Button>
          <Button href="/rush/vote" size="sm" variant="light">My vote</Button>
          <Button href="/rush/vote/reveal" size="sm" variant="gold">Reveal results</Button>
        </div>
      </Hero>
      <div className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-8">
        {(notice || error || queueError) && (
          <div className="mb-4 space-y-2">
            <Notice tone="error">{notice}</Notice>
            <Notice tone="error">{error}</Notice>
            <Notice tone="error">{queueError}</Notice>
          </div>
        )}
        {state?.revealStarted && <Notice className="mb-4">The reveal has started. Bid motions are finished for this season.</Notice>}
        {!state || !queue ? (
          <Spinner />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
            <div className="space-y-4 lg:sticky lg:top-[calc(var(--header-h)+1.25rem)] lg:order-2">
              <RunFloor state={state} skew={skew} busy={busy} next={next} act={act} />
              <Headcount value={state.headcount} apply={apply} />
            </div>
            <div className="lg:order-1">
              <RunQueue queue={queue} floorId={state.floor?.id} nextId={state.floor ? null : next?.id} passed={passed} locked={locked || busy} onPick={pick} />
            </div>
          </div>
        )}
      </div>
    </>
  );
}

export default function RunVotePage() {
  return (
    <ProtectedRoute role="brother">
      <LiveGate permission="rush.vote.run" denied={RUN_ONLY}>{(live) => <Runner live={live} />}</LiveGate>
    </ProtectedRoute>
  );
}
