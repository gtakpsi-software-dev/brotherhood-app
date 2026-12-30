"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import { quickChoiceStyle, voteHeading, prefillText } from "./quickVoteText";

function useAction(onRoom) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const run = async (key, call, fallback) => {
    setBusy(key);
    setError("");
    try {
      const { data } = await call();
      if (data?.data?.votes) onRoom(data.data);
      return true;
    } catch (err) {
      setError(errorMessage(err, fallback));
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { busy, error, run };
}

function Ballot({ vote, onRoom }) {
  const { busy, error, run } = useAction(onRoom);
  return (
    <div className="fixed inset-0 z-[55] flex items-end justify-center bg-navy-deep/60 backdrop-blur-sm sm:items-center sm:p-4">
      <div role="dialog" aria-modal="true" aria-label="Quick vote" className="w-full max-w-md space-y-5 rounded-t-[30px] bg-paper px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-5 shadow-2xl sm:rounded-[30px] sm:pb-6">
        <div className="space-y-1 text-center">
          <p className="font-display text-xs uppercase tracking-[0.18em] text-gold-deep">{vote.groupLabel} · blind vote</p>
          <p className="font-display text-2xl uppercase leading-tight tracking-[0.06em] text-navy">{voteHeading(vote)}</p>
          <Link href={`/rush/bidcom/${vote.code}`} className="hit text-sm text-ink-soft underline underline-offset-4">{vote.code}</Link>
        </div>
        <div className={`grid gap-2.5 ${vote.choices.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
          {vote.choices.map((choice) => (
            <button
              key={choice.key}
              type="button"
              disabled={Boolean(busy)}
              onClick={() => run(choice.key, () => rushAPI.castQuickVote(vote.id, choice.key), "Your vote didn't go through. Try again.")}
              className={`min-h-20 rounded-[22px] font-display text-xl uppercase tracking-[0.08em] transition-transform active:scale-[0.97] disabled:opacity-60 ${quickChoiceStyle(choice.key)}`}
            >
              {busy === choice.key ? "..." : choice.label}
            </button>
          ))}
        </div>
        <p className="text-center text-xs text-muted">One tap. Nobody sees how you voted.</p>
        {error && <p className="text-center text-sm text-danger" role="alert">{error}</p>}
      </div>
    </div>
  );
}

function Waiting({ vote, onRoom }) {
  const { busy, error, run } = useAction(onRoom);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        {vote.myVote ? <CheckIcon className="h-5 w-5 shrink-0 text-success" aria-hidden /> : <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-gold" aria-hidden />}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-ink">
            {vote.code} · {voteHeading(vote)}
          </p>
          <p className="text-xs text-muted">
            {vote.myVote ? "Your vote is in. " : `${vote.groupLabel} is voting. `}
            {vote.votesIn} of {vote.eligible} voted
          </p>
        </div>
        {vote.canEnd && (
          <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => run("end", () => rushAPI.endQuickVote(vote.id), "Couldn't end the vote.")}>
            {busy ? "Ending..." : "End vote"}
          </Button>
        )}
      </div>
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    </div>
  );
}

function Result({ vote, columns, isLead, onRoom, onDismiss }) {
  const { busy, error, run } = useAction(onRoom);
  const [moved, setMoved] = useState(false);
  const target = vote.result?.outcome && vote.kind === "move" ? vote.result.outcome : null;
  const placed = moved || (target && vote.card?.column === target);
  const canMove = isLead && target && vote.card && !placed;
  const label = columns?.find((c) => c.key === target)?.label || vote.choices.find((c) => c.key === target)?.label;

  const move = async () => {
    const ok = await run("move", () => rushAPI.moveCard(vote.code, { column: target, version: vote.card.version }), "Couldn't move the card.");
    if (ok) setMoved(true);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-display text-xs uppercase tracking-[0.16em] text-gold-deep">{vote.groupLabel} · {vote.code}</p>
          <p className="mt-0.5 text-lg font-semibold leading-snug text-ink">{vote.result?.text}</p>
          {prefillText(vote.result?.prefilled) && <p className="text-xs text-muted">{prefillText(vote.result.prefilled)}</p>}
          {placed && <p className="text-xs text-success">On the sorting board: {label}.</p>}
        </div>
        <button type="button" onClick={onDismiss} aria-label="Dismiss result" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-mist">
          <XMarkIcon className="h-5 w-5" aria-hidden />
        </button>
      </div>
      {canMove && (
        <Button size="sm" className="w-full" disabled={Boolean(busy)} onClick={move}>
          {busy ? "Moving..." : `Move to ${label}`}
        </Button>
      )}
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    </div>
  );
}

export default function QuickVoteDock({ room, onRoom, columns }) {
  const [dismissed, setDismissed] = useState(() => new Set());
  if (!room) return null;
  const ballot = room.votes.find((v) => v.status === "open" && v.canVote && !v.myVote);
  if (ballot) return <Ballot key={ballot.id} vote={ballot} onRoom={onRoom} />;
  const shown = room.votes.filter((v) => v.status === "open" || (v.result && !dismissed.has(v.id)));
  if (!shown.length) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(var(--tabbar-h)+env(safe-area-inset-bottom)+0.75rem)] z-40 flex justify-center px-3 sm:bottom-6 sm:justify-end sm:px-6">
      <div className="pointer-events-auto w-full max-w-md space-y-3 rounded-[26px] border border-gold/40 bg-paper p-4 shadow-[0_12px_40px_rgba(0,48,87,0.25)]">
        {shown.map((vote, index) => (
          <div key={vote.id} className={index ? "border-t border-line pt-3" : ""}>
            {vote.status === "open" ? (
              <Waiting vote={vote} onRoom={onRoom} />
            ) : (
              <Result
                vote={vote}
                columns={columns}
                isLead={room.isLead || room.canManage}
                onRoom={onRoom}
                onDismiss={() => setDismissed((current) => new Set([...current, vote.id]))}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
