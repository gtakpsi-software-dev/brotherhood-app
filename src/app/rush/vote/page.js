"use client";

import { useState } from "react";
import { CheckIcon } from "@heroicons/react/24/solid";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import LiveGate from "@/components/rush/LiveGate";
import RusheePhoto from "@/components/rush/RusheePhoto";
import useVoteState from "@/components/rush/useVoteState";
import { bidResult, fullName, inCloudResult, inCloudState, pledgeClassTitle, plural, progressText } from "@/components/rush/revealText";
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

function Rushee({ rushee }) {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <RusheePhoto
        rushee={rushee}
        eager
        className="aspect-[4/5] h-[24dvh] max-h-80 min-h-36 w-auto rounded-[28px] text-5xl shadow-[0_8px_30px_rgba(0,48,87,0.12)]"
      />
      <div className="min-w-0">
        <p className="font-display text-2xl uppercase leading-tight tracking-[0.08em] text-ink">
          {rushee.firstName} {rushee.lastName}
        </p>
        {factsLine(rushee) && <p className="mt-1 text-base text-ink-soft">{factsLine(rushee)}</p>}
      </div>
    </div>
  );
}

const CHOICE_STYLE = {
  yes: "bg-success text-paper active:brightness-95",
  no: "bg-danger text-paper active:brightness-95",
  abstain: "border border-line bg-mist text-ink-soft active:bg-line",
};

function Choice({ choice, picked, dimmed, busy, disabled, onPick, size }) {
  return (
    <button
      type="button"
      onClick={() => onPick(choice.key)}
      disabled={disabled}
      aria-pressed={picked}
      className={`relative flex w-full items-center justify-center rounded-[22px] px-4 font-display uppercase leading-tight tracking-[0.08em] transition disabled:opacity-60 ${size} ${
        CHOICE_STYLE[choice.key] || CHOICE_STYLE.abstain
      } ${picked ? "ring-4 ring-gold-bright ring-offset-2 ring-offset-paper" : ""} ${dimmed ? "opacity-50" : ""}`}
    >
      {picked && <CheckIcon className="absolute left-3 top-3 h-6 w-6" aria-hidden />}
      {busy ? "Sending..." : choice.label}
    </button>
  );
}

function Choices({ choices, myVote, busy, disabled, onPick }) {
  const byKey = Object.fromEntries(choices.map((c) => [c.key, c]));
  const sideBySide = Boolean(byKey.yes && byKey.no);
  const rest = sideBySide ? choices.filter((c) => c.key !== "yes" && c.key !== "no") : choices;
  const props = (c) => ({ choice: c, picked: myVote === c.key, dimmed: Boolean(myVote) && myVote !== c.key, busy: busy === c.key, disabled, onPick });
  return (
    <>
      {rest.map((c) => (
        <Choice key={c.key} {...props(c)} size={c.key === "abstain" ? "min-h-14 text-base" : "min-h-20 text-lg"} />
      ))}
      {sideBySide && (
        <div className="grid grid-cols-2 gap-3">
          <Choice {...props(byKey.no)} size="min-h-28 text-lg" />
          <Choice {...props(byKey.yes)} size="min-h-28 text-lg" />
        </div>
      )}
    </>
  );
}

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
        <div className="flex items-center gap-3 rounded-[22px] border border-success/30 bg-success/5 px-4 py-2 text-left">
          <CheckIcon className="h-6 w-6 shrink-0 text-success" aria-hidden />
          <p className="text-base text-ink">
            Your vote: <span className="font-semibold">{choiceLabel(ballot, myVote)}</span>
            {ballot.allowChange && <span className="block text-sm text-muted">Tap another choice to change it.</span>}
          </p>
        </div>
      ) : (
        <p className="text-center text-base text-ink-soft">Vote now. Nobody sees how you voted.</p>
      )}
      <Choices choices={ballot.choices} myVote={myVote} busy={busy} disabled={Boolean(busy) || locked} onPick={pick} />
      <Notice tone="error">{error}</Notice>
    </div>
  );
}

function Faces({ rushees }) {
  return (
    <ul className="flex flex-wrap justify-center gap-2 text-left">
      {rushees.map((r) => (
        <li key={r.id} className="w-[calc((100%-1.5rem)/4)] min-w-0">
          <RusheePhoto rushee={r} className="aspect-[4/5] w-full rounded-[14px] text-sm" />
          <p className="mt-1 truncate text-xs text-ink">{fullName(r)}</p>
        </li>
      ))}
    </ul>
  );
}

function Outcome({ shown, passed, text }) {
  if (!shown) return <p className="text-base text-muted">Result coming up on the projector.</p>;
  return <p className={`font-display text-3xl uppercase tracking-[0.1em] ${passed ? "text-gold-deep" : "text-muted"}`}>{text}</p>;
}

function RevealStep({ reveal }) {
  let body;
  if (reveal.kind === "bid") {
    body = (
      <>
        <Rushee rushee={reveal.rushee} />
        <div className="border-t border-line pt-4">
          <Outcome shown={reveal.shown} passed={reveal.passed} text={bidResult(reveal.passed)} />
        </div>
      </>
    );
  } else if (reveal.kind === "inCloud") {
    body = (
      <>
        <p className="font-display text-2xl uppercase tracking-[0.08em] text-ink">In cloud · {plural(reveal.rushees.length, "rushee")}</p>
        <Faces rushees={reveal.rushees} />
        <div className="border-t border-line pt-4">
          {reveal.shown ? <Outcome shown passed={reveal.passed} text={inCloudResult(reveal.passed)} /> : <p className="text-base text-muted">{inCloudState(reveal.status)}</p>}
        </div>
      </>
    );
  } else {
    body = (
      <>
        <p className={`font-display text-2xl uppercase tracking-[0.08em] ${reveal.shown ? "text-gold-deep" : "text-ink"}`}>{pledgeClassTitle(reveal.title)}</p>
        {reveal.shown ? (
          reveal.rushees.length ? <Faces rushees={reveal.rushees} /> : <p className="text-base text-muted">No bids this season.</p>
        ) : (
          <p className="text-base text-muted">Coming up on the projector.</p>
        )}
      </>
    );
  }
  return (
    <div className={`${panel} space-y-4 py-6`}>
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">Results · {progressText(reveal)}</p>
      {body}
    </div>
  );
}

function Floor({ state, onVoted }) {
  const { floor, ballot, lastClosed, revealStarted } = state;

  if (ballot) {
    const groupTitle = ballot.subject.type === "group" ? `In cloud · ${ballot.subject.count} ${ballot.subject.count === 1 ? "rushee" : "rushees"}` : null;
    return (
      <div className="space-y-4">
        <div className={`${panel} space-y-3 py-5`}>
          {floor && ballot.kind === "bid" ? <Rushee rushee={floor} /> : groupTitle && <p className="font-display text-2xl uppercase tracking-[0.08em] text-ink">{groupTitle}</p>}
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
  if (state.reveal) return <RevealStep reveal={state.reveal} />;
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
