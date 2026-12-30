"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import Hero from "@/components/feedback/Hero";
import { NotesFold } from "@/components/rush/FloorNotes";
import Headcount from "@/components/rush/Headcount";
import LiveGate from "@/components/rush/LiveGate";
import RunFloor from "@/components/rush/RunFloor";
import RunQueue from "@/components/rush/RunQueue";
import useFloorNotes from "@/components/rush/useFloorNotes";
import useVoteState from "@/components/rush/useVoteState";
import Button from "@/components/ui/Button";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const RUN_ONLY = { title: "Run the vote", description: "Only the VPO or EVP runs the bid vote. Your voting screen is at Rush, Vote." };

const UNRELEASED = [
  { key: "comments", label: "rush comments" },
  { key: "bidcom", label: "bid comm notes" },
];

const MID_BEAT_MS = 1750;
const CLOSED_BEAT_MS = 1600;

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
  const { state, latest, error, skew, apply } = useVoteState();
  const notes = useFloorNotes(state);
  const { queue, error: queueError } = useQueue(state?.boardVersion);
  const [passed, setPassed] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const passedRef = useRef(passed);
  const queueRef = useRef(queue);
  const busyRef = useRef(false);
  const advanceTimer = useRef(null);
  queueRef.current = queue;

  useEffect(() => {
    passedRef.current = readPassed(seasonId);
    setPassed(passedRef.current);
  }, [seasonId]);
  useEffect(() => () => clearTimeout(advanceTimer.current), []);

  const savePassed = (change) => {
    const updated = new Set(passedRef.current);
    change(updated);
    passedRef.current = updated;
    writePassed(seasonId, updated);
    setPassed(updated);
  };

  const pass = (card) => card && savePassed((set) => set.add(`${card.id}:${card.column}`));
  const unpass = (card) => card && savePassed((set) => set.delete(`${card.id}:${card.column}`));

  const nextAfter = (current, passedSet) =>
    (queueRef.current ? queueRef.current.columns.flatMap((c) => c.cards) : []).find((c) => c.id !== current?.floor?.id && !passedSet.has(`${c.id}:${c.column}`)) || null;

  const next = nextAfter(state, passed);

  const act = async (kind, arg) => {
    if (busyRef.current) return;
    busyRef.current = true;
    clearTimeout(advanceTimer.current);
    setBusy(true);
    setNotice("");
    const current = latest.current;
    const ballot = current.ballot;
    const calls = {
      floor: () => rushAPI.voteFloor(arg),
      mid: () => rushAPI.voteMid(arg),
      dismiss: () => rushAPI.dismissMid(),
      undo: () => rushAPI.voteUndo(arg),
      bid: () => rushAPI.startBallot({ kind: "bid", rusheeId: arg }),
      open: () => rushAPI.openBallot(ballot?.id),
      timer: () => rushAPI.voteTimer(ballot?.id, arg),
      close: () => rushAPI.closeBallot(ballot?.id),
      skip: () => rushAPI.voteSkip(),
    };
    let beat = null;
    try {
      const { data } = await calls[kind]();
      if (kind === "mid" || kind === "skip") pass(current.floor);
      if (kind === "undo") unpass(data.data.floor);
      apply(data.data);
      if (kind === "mid") beat = MID_BEAT_MS;
      if (kind === "skip" && !ballot) beat = 0;
      if (kind === "close" && ballot?.kind === "bid") beat = CLOSED_BEAT_MS;
    } catch (err) {
      setNotice(errorMessage(err, "That didn't work. Try again."));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
    if (beat !== null) advanceTimer.current = setTimeout(advance, beat);
  };

  const advance = () => {
    const current = latest.current;
    if (!current || current.ballot || current.floor || current.revealStarted || busyRef.current) return;
    const card = nextAfter(current, passedRef.current);
    if (card) act("floor", card.id);
  };

  const nameOf = (id) => {
    const card = queue ? [...queue.columns.flatMap((c) => c.cards), ...(queue.voted || [])].find((c) => c.id === id) : null;
    return card ? `${card.firstName} ${card.lastName}` : "";
  };

  const pick = (card) => {
    if (card.id === state?.floor?.id) return;
    act("floor", card.id);
  };

  const locked = Boolean(state?.ballot);
  const inCloudCount = queue?.columns.find((c) => c.key === "IN_CLOUD")?.cards.length || 0;
  const hidden = UNRELEASED.filter(({ key }) => !live.season.releases?.[key]).map(({ label }) => label);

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
        {hidden.length > 0 && live.can("rush.release") && state && !state.revealStarted && (
          <Notice className="mb-4">
            Brothers can&apos;t see {hidden.join(" or ")} yet, on rushee pages, their phones or the projector.{" "}
            <Link href="/rush/admin?tab=voting" className="underline underline-offset-4">Open them up</Link>
          </Notice>
        )}
        {state?.revealStarted && <Notice className="mb-4">The reveal has started. Bid motions are finished for this season.</Notice>}
        {!state || !queue ? (
          <Spinner />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
            <div className="space-y-4 lg:sticky lg:top-[calc(var(--header-h)+1.25rem)] lg:order-2">
              <RunFloor state={state} skew={skew} busy={busy} next={next} act={act} nameOf={nameOf} inCloudCount={inCloudCount} />
              <Headcount value={state.headcount} apply={apply} />
            </div>
            <div className="space-y-4 lg:order-1">
              {notes && <NotesFold key={notes.floorId} season={live.season} notes={notes} />}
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
