"use client";

import { useState } from "react";
import { CheckIcon } from "@heroicons/react/24/solid";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import LiveGate from "@/components/rush/LiveGate";
import RusheePhoto from "@/components/rush/RusheePhoto";
import useVoteState from "@/components/rush/useVoteState";
import { choiceLabel, factsLine } from "@/components/rush/voteText";
import Button from "@/components/ui/Button";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const panel = "rounded-[30px] border border-line bg-paper px-5 py-8 text-center";

function Waiting({ title, children }) {
  return (
    <div className={`${panel} py-14`}>
      <p className="font-display text-xl uppercase tracking-[0.1em] text-ink">{title}</p>
      {children && <p className="mx-auto mt-2 max-w-xs text-base text-muted">{children}</p>}
    </div>
  );
}

function Rushee({ rushee, compact }) {
  return (
    <div className={`flex items-center gap-4 ${compact ? "text-left" : "flex-col text-center"}`}>
      <RusheePhoto
        rushee={rushee}
        eager
        className={compact ? "h-16 w-14 rounded-2xl text-lg" : "aspect-[4/5] w-44 rounded-[28px] text-4xl shadow-[0_8px_30px_rgba(0,48,87,0.12)]"}
      />
      <div className="min-w-0">
        <p className={`font-display uppercase tracking-[0.08em] text-ink ${compact ? "text-xl leading-tight" : "text-3xl leading-tight"}`}>
          {rushee.firstName} {rushee.lastName}
        </p>
        {factsLine(rushee) && <p className="mt-1 text-base text-ink-soft">{factsLine(rushee)}</p>}
      </div>
    </div>
  );
}

const CHOICE_STYLE = {
  yes: { idle: "bg-navy text-paper active:bg-navy-deep", picked: "bg-navy text-paper ring-4 ring-gold-bright" },
  no: { idle: "border-2 border-navy bg-paper text-navy active:bg-navy/5", picked: "border-2 border-navy bg-navy-soft text-paper ring-4 ring-gold-bright" },
  abstain: { idle: "border border-line bg-mist text-ink-soft active:bg-line", picked: "border border-ink-soft bg-ink-soft text-paper ring-4 ring-gold-bright" },
};

function Ballot({ ballot, myVote, canVote, onVoted }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const locked = Boolean(myVote) && !ballot.allowChange;

  const pick = async (choice) => {
    if (busy || choice === myVote || locked) return;
    setBusy(choice);
    setError("");
    try {
      await rushAPI.castVote(ballot.id, choice);
      onVoted(choice);
    } catch (err) {
      setError(errorMessage(err, "Your vote didn't go through. Try again."));
    } finally {
      setBusy(null);
    }
  };

  if (!canVote) return <Notice>Only brothers vote. You can follow along here.</Notice>;

  return (
    <div className="space-y-3">
      {myVote ? (
        <div className="flex items-center gap-3 rounded-[22px] border border-success/30 bg-success/5 px-4 py-3 text-left">
          <CheckIcon className="h-6 w-6 shrink-0 text-success" aria-hidden />
          <p className="text-base text-ink">
            Your vote: <span className="font-semibold">{choiceLabel(ballot, myVote)}</span>
            {ballot.allowChange && <span className="block text-sm text-muted">Tap another choice to change it.</span>}
          </p>
        </div>
      ) : (
        <p className="text-center text-base text-ink-soft">Vote now. Nobody sees how you voted.</p>
      )}
      {ballot.choices.map((c) => {
        const style = CHOICE_STYLE[c.key] || CHOICE_STYLE.abstain;
        const picked = myVote === c.key;
        return (
          <button
            key={c.key}
            type="button"
            onClick={() => pick(c.key)}
            disabled={Boolean(busy) || locked}
            aria-pressed={picked}
            className={`relative flex w-full items-center justify-center rounded-[22px] px-12 font-display uppercase tracking-[0.08em] transition disabled:opacity-60 ${
              c.key === "abstain" ? "min-h-16 text-base" : "min-h-24 text-xl"
            } ${picked ? style.picked : style.idle}`}
          >
            {picked && <CheckIcon className="absolute left-5 h-6 w-6" aria-hidden />}
            {busy === c.key ? "Sending..." : c.label}
          </button>
        );
      })}
      <Notice tone="error">{error}</Notice>
    </div>
  );
}

function Floor({ state, onVoted }) {
  const { floor, ballot, lastClosed, revealStarted } = state;

  if (ballot) {
    const groupTitle = ballot.subject.type === "group" ? `In cloud · ${ballot.subject.count} ${ballot.subject.count === 1 ? "rushee" : "rushees"}` : null;
    return (
      <div className="space-y-4">
        <div className={`${panel} space-y-4 py-6`}>
          {floor && ballot.kind === "bid" ? <Rushee rushee={floor} compact={ballot.status === "open"} /> : groupTitle && <p className="font-display text-2xl uppercase tracking-[0.08em] text-ink">{groupTitle}</p>}
          <p className="text-base text-ink-soft">{ballot.motionText}</p>
          {ballot.stipulations && <p className="text-sm text-muted">Stipulations: {ballot.stipulations}</p>}
          {ballot.status === "discussion" && (
            <div className="border-t border-line pt-4">
              <p className="font-display text-3xl uppercase tracking-[0.12em] text-navy">Discussion</p>
              <p className="mt-2 text-sm text-muted">Voting opens when the runner opens it.</p>
            </div>
          )}
        </div>
        {ballot.status === "open" && <Ballot key={ballot.id} ballot={ballot} myVote={state.myVote} canVote={state.canVote} onVoted={onVoted} />}
      </div>
    );
  }
  if (floor) {
    return (
      <div className={`${panel} space-y-5`}>
        <Rushee rushee={floor} />
        <p className="text-base text-muted">On the floor. Waiting for a motion.</p>
      </div>
    );
  }
  if (lastClosed) {
    const result = lastClosed.result;
    return (
      <Waiting title="Vote closed">
        {result ? (result.passed ? "Passed." : "Failed.") : revealStarted ? "Results are being read out now." : "Results are sealed until the end."}
      </Waiting>
    );
  }
  if (revealStarted) return <Waiting title="Reading results">Results are being read out now.</Waiting>;
  return <Waiting title="Waiting for the next rushee">This screen updates on its own.</Waiting>;
}

function VoteScreen({ live }) {
  const { state, error, setMyVote } = useVoteState();

  return (
    <div className="mx-auto w-full max-w-md flex-1 px-4 pb-10 pt-4">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-deep">Rush · {live.season.name}</p>
          <h1 className="font-display text-xl uppercase tracking-[0.12em] text-ink">Bid vote</h1>
        </div>
        {state?.canRun && <Button href="/rush/vote/run" size="sm" variant="outline">Run</Button>}
      </div>
      {error && <Notice tone="error" className="mb-3">{error}</Notice>}
      {state ? <Floor state={state} onVoted={setMyVote} /> : !error && <Spinner />}
    </div>
  );
}

export default function VotePage() {
  return (
    <ProtectedRoute role="brother">
      <LiveGate>{(live) => <VoteScreen live={live} />}</LiveGate>
    </ProtectedRoute>
  );
}
