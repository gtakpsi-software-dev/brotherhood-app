"use client";

import Countdown from "./Countdown";
import AttendanceBadges from "./FloorBadges";
import RusheePhoto from "./RusheePhoto";
import ScoreAverages from "./ScoreAverages";
import { COLUMN_LABEL, clock, factsLine, thresholdText } from "./voteText";
import Button from "@/components/ui/Button";

const big = "w-full min-h-14 text-base!";

function Current({ rushee, scores, attendance }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-4">
        <RusheePhoto rushee={rushee} eager className="h-24 w-20 rounded-[20px] text-2xl" />
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold-deep">{COLUMN_LABEL[rushee.column] || rushee.column} · on the floor</p>
          <p className="mt-1 font-display text-2xl uppercase leading-tight tracking-[0.08em] text-ink">
            {rushee.firstName} {rushee.lastName}
          </p>
          {factsLine(rushee) && <p className="text-sm text-ink-soft">{factsLine(rushee)}</p>}
        </div>
      </div>
      <ScoreAverages scores={scores} />
      <AttendanceBadges attendance={attendance} />
    </div>
  );
}

function TimerControls({ timer, skew, busy, act }) {
  const running = Boolean(timer.runningSince);
  const set = (action, minutes) => act("timer", minutes ? { action, minutes } : { action });
  return (
    <div className="rounded-[22px] bg-mist px-4 py-4">
      <Countdown timer={timer} skew={skew} labelClassName="text-xs" digitsClassName="mt-2 text-4xl" barClassName="mx-auto mt-3 h-1 w-40" />
      <div className="mt-4 grid grid-cols-2 gap-2">
        {running ? (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => set("pause")}>Pause</Button>
        ) : timer.paused ? (
          <Button size="sm" disabled={busy} onClick={() => set("resume")}>Resume</Button>
        ) : (
          <Button size="sm" disabled={busy} onClick={() => set("start")}>Start {clock(timer.remainingMs)}</Button>
        )}
        <Button size="sm" variant="ghost" disabled={busy || (!running && !timer.paused && timer.remainingMs === timer.durationMs)} onClick={() => set("reset")}>Reset</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => set("add", 1)}>+1 min</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => set("add", 2)}>+2 min</Button>
      </div>
      <p className="mt-2 text-center text-xs text-muted">Only you and the projector see the timer. Nothing happens at 0:00.</p>
    </div>
  );
}

function BallotControls({ ballot, skew, busy, act }) {
  if (ballot.status === "discussion") {
    return (
      <div className="space-y-3">
        <TimerControls timer={ballot.timer} skew={skew} busy={busy} act={act} />
        <Button className={big} disabled={busy} onClick={() => act("open")}>Open vote</Button>
        <Button className={big} variant="ghost" disabled={busy} onClick={() => act("skip")}>Withdraw motion</Button>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="rounded-[22px] bg-navy px-4 py-5 text-center text-paper">
        <p className="text-xs uppercase tracking-[0.18em] text-gold-light">Voting open</p>
        <p className="mt-2 font-sans text-4xl font-medium leading-none tabular-nums">{ballot.votesIn}</p>
        <p className="text-sm text-paper/80">{ballot.votesIn === 1 ? "vote" : "votes"} in</p>
      </div>
      <Button className={big} variant="gold" disabled={busy} onClick={() => act("close")}>Close vote</Button>
    </div>
  );
}

export default function RunFloor({ state, skew, busy, next, act }) {
  const { floor, scores, attendance, ballot, lastClosed, settings } = state;
  const rules = `Bids pass at ${thresholdText(settings.bidThreshold)} · ${settings.discussionMinutes} min discussion timer`;

  let body;
  if (ballot) {
    body = (
      <>
        {floor && ballot.kind === "bid" && <Current rushee={floor} scores={scores} attendance={attendance} />}
        <p className="text-base text-ink">{ballot.motionText}</p>
        <BallotControls ballot={ballot} skew={skew} busy={busy} act={act} />
      </>
    );
  } else if (floor) {
    const inCloud = floor.column === "IN_CLOUD";
    body = (
      <>
        <Current rushee={floor} scores={scores} attendance={attendance} />
        {inCloud ? (
          <>
            <p className="text-sm text-muted">If a brother says &ldquo;mid&rdquo;, move them now. No vote.</p>
            <Button className={big} disabled={busy} onClick={() => act("mid", floor.id)}>Mid</Button>
          </>
        ) : (
          <>
            <p className="text-sm text-muted">Tap after a brother motions to extend a bid and it&apos;s seconded out loud. Discussion starts; voting waits until you open it.</p>
            <Button className={big} disabled={busy} onClick={() => act("bid", floor.id)}>Motion seconded: extend a bid</Button>
          </>
        )}
        <Button className={big} variant="outline" disabled={busy} onClick={() => act("skip")}>No motion, next</Button>
      </>
    );
  } else {
    body = (
      <>
        {lastClosed && (
          <div className="rounded-[22px] border border-success/30 bg-success/5 px-4 py-3 text-sm text-ink">
            Vote closed. The result is sealed until the reveal.
          </div>
        )}
        {next ? (
          <Button className={big} disabled={busy} onClick={() => act("floor", next.id)}>
            Next: {next.firstName} {next.lastName}
          </Button>
        ) : (
          <p className="text-base text-muted">Everyone in the queue has had a turn. Start the reveal when you&apos;re ready.</p>
        )}
        <p className="text-sm text-muted">Or tap any rushee in the queue to put them on the floor.</p>
      </>
    );
  }

  return (
    <section className="space-y-4 rounded-[30px] border border-line bg-paper p-5">
      {body}
      <p className="border-t border-line pt-3 text-xs text-muted">{rules}</p>
    </section>
  );
}
