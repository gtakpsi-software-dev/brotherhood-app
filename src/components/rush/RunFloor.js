"use client";

import { useEffect, useState } from "react";
import { ArrowUturnLeftIcon } from "@heroicons/react/24/outline";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import Countdown from "./Countdown";
import AttendanceBadges from "./FloorBadges";
import RusheePhoto from "./RusheePhoto";
import ScoreAverages from "./ScoreAverages";
import { COLUMN_LABEL, clock, everyoneVoted, factsLine, thresholdText, votesLabel } from "./voteText";
import Button from "@/components/ui/Button";

const big = "w-full min-h-14 text-base!";
const UNDO_MS = 10000;

function MidCalls({ count, busy, act, rusheeId }) {
  return (
    <div className="rounded-[22px] border-2 border-gold bg-gold-soft px-4 py-4" role="status" aria-live="polite">
      <p className="font-display text-xl uppercase tracking-[0.1em] text-navy-deep">Mid called ({count})</p>
      <p className="mt-1 text-sm text-ink-soft">{count === 1 ? "A brother" : `${count} brothers`} tapped Mid on their phone. You don&apos;t see who.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button disabled={busy} onClick={() => act("mid", rusheeId)}>Confirm</Button>
        <Button variant="outline" disabled={busy} onClick={() => act("dismiss")}>Dismiss</Button>
      </div>
    </div>
  );
}

function UndoBar({ undo, skew, name, busy, act }) {
  const [now, setNow] = useState(() => Date.now());
  const left = UNDO_MS - (now + skew - new Date(undo.at).getTime());

  useEffect(() => {
    if (left <= 0) return undefined;
    const tick = setTimeout(() => setNow(Date.now()), Math.min(left, 1000));
    return () => clearTimeout(tick);
  }, [left]);

  if (left <= 0) return null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-[18px] bg-mist px-4 py-2">
      <p className="min-w-0 text-sm text-ink-soft">
        {undo.type === "mid" ? "Moved to Mid" : "Skipped"}: <span className="font-semibold text-ink">{name || "rushee"}</span>
      </p>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => act("undo", undo.rusheeId)}>
        <ArrowUturnLeftIcon className="h-4 w-4" aria-hidden />
        Undo {Math.ceil(left / 1000)}s
      </Button>
    </div>
  );
}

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

const parseClock = (text) => {
  const match = /^\s*(\d{1,2})(?::([0-5]\d))?\s*$/.exec(text);
  if (!match) return null;
  const seconds = Number(match[1]) * 60 + Number(match[2] || 0);
  return seconds <= 3600 ? seconds : null;
};

function SetTime({ timer, busy, act }) {
  const [text, setText] = useState("");
  const seconds = parseClock(text);
  const submit = (e) => {
    e.preventDefault();
    if (seconds === null) return;
    act("timer", { action: "set", seconds });
    setText("");
  };
  return (
    <form onSubmit={submit} className="mt-3 flex items-center gap-2">
      <label className="sr-only" htmlFor="set-time">Set the time</label>
      <input
        id="set-time"
        inputMode="numeric"
        placeholder={clock(timer.remainingMs)}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="min-h-11 w-full min-w-0 rounded-full border border-line bg-paper px-4 text-center text-base tabular-nums text-ink outline-none focus:border-navy"
      />
      <Button size="sm" type="submit" variant="outline" disabled={busy || seconds === null}>Set</Button>
    </form>
  );
}

function TimerControls({ timer, skew, busy, act }) {
  const running = Boolean(timer.runningSince);
  const set = (action, extra) => act("timer", { action, ...extra });
  return (
    <div className="rounded-[22px] bg-mist px-4 py-4">
      <Countdown timer={timer} skew={skew} labelClassName="text-xs" digitsClassName="mt-2 text-4xl" barClassName="mx-auto mt-3 h-1 w-40" />
      <div className="mt-4 grid grid-cols-3 gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={() => set("adjust", { seconds: -15 })} aria-label="Take off 15 seconds">−15s</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => set("adjust", { seconds: 15 })} aria-label="Add 15 seconds">+15s</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => set("add", { minutes: 1 })}>+1 min</Button>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {running ? (
          <Button size="sm" disabled={busy} onClick={() => set("pause")}>Pause</Button>
        ) : timer.paused ? (
          <Button size="sm" disabled={busy} onClick={() => set("resume")}>Resume</Button>
        ) : (
          <Button size="sm" disabled={busy} onClick={() => set("start")}>Start {clock(timer.remainingMs)}</Button>
        )}
        <Button size="sm" variant="ghost" disabled={busy || (!running && !timer.paused && timer.remainingMs === timer.durationMs)} onClick={() => set("reset")}>Reset</Button>
      </div>
      {!running && <SetTime timer={timer} busy={busy} act={act} />}
      <p className="mt-2 text-center text-xs text-muted">Only you and the projector see the timer. Nothing happens at 0:00.</p>
    </div>
  );
}

function BallotControls({ ballot, headcount, skew, busy, act }) {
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
        <p className="text-sm text-paper/80">{votesLabel(ballot.votesIn, headcount)}</p>
        {everyoneVoted(ballot.votesIn, headcount) && (
          <p className="mx-auto mt-3 flex w-fit items-center gap-1.5 rounded-full bg-paper/10 px-3 py-1 text-sm text-gold-light">
            <CheckCircleIcon className="h-4 w-4" aria-hidden />
            Everyone&apos;s voted
          </p>
        )}
      </div>
      <Button className={big} variant="gold" disabled={busy} onClick={() => act("close")}>Close vote</Button>
    </div>
  );
}

const lastMotion = (count) =>
  count
    ? `${count === 1 ? "1 rushee is" : `${count} rushees are`} left in the In cloud. They get the last motion, on the reveal page.`
    : "Nobody is left in the In cloud, so there's no last motion.";

export default function RunFloor({ state, skew, busy, next, act, nameOf, inCloudCount }) {
  const { floor, scores, attendance, ballot, lastClosed, settings, headcount, undo } = state;
  const rules = `Bids pass at ${thresholdText(settings.bidThreshold)} · ${settings.discussionMinutes} min discussion timer`;

  let body;
  if (ballot) {
    body = (
      <>
        {floor && ballot.kind === "bid" && <Current rushee={floor} scores={scores} attendance={attendance} />}
        <p className="text-base text-ink">{ballot.motionText}</p>
        <BallotControls ballot={ballot} headcount={headcount} skew={skew} busy={busy} act={act} />
      </>
    );
  } else if (floor) {
    const inCloud = floor.column === "IN_CLOUD";
    body = (
      <>
        <Current rushee={floor} scores={scores} attendance={attendance} />
        {inCloud ? (
          <>
            {state.midCalls > 0 && <MidCalls count={state.midCalls} busy={busy} act={act} rusheeId={floor.id} />}
            <p className="text-sm text-muted">
              If a brother says &ldquo;mid&rdquo;, move them now. No vote.{settings.anonymousMid ? " Brothers can also tap Mid on their phones." : ""}
            </p>
            <Button className={big} disabled={busy} onClick={() => act("mid", floor.id)}>Mid</Button>
          </>
        ) : (
          <>
            {floor.column === "VOTED_ON" && (
              <p className="rounded-[18px] border border-gold/40 bg-gold-soft px-4 py-3 text-sm text-ink">Re-vote. Only this new vote will count at the reveal.</p>
            )}
            <p className="text-sm text-muted">Tap after a brother motions to extend a bid and it&apos;s seconded out loud. Discussion starts; voting waits until you open it.</p>
            <Button className={big} disabled={busy} onClick={() => act("bid", floor.id)}>Motion seconded: extend a bid</Button>
          </>
        )}
        <Button className={big} variant="outline" disabled={busy} onClick={() => act("skip")}>{inCloud ? "No mid, next" : "No motion, next"}</Button>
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
          <p className="text-base text-muted">Everyone in the queue has had a turn. {lastMotion(inCloudCount)}</p>
        )}
        <p className="text-sm text-muted">Or tap any rushee in the queue to put them on the floor.</p>
      </>
    );
  }

  return (
    <section className="space-y-4 rounded-[30px] border border-line bg-paper p-5">
      {body}
      {undo && !ballot && <UndoBar key={`${undo.type}:${undo.at}`} undo={undo} skew={skew} name={nameOf(undo.rusheeId)} busy={busy} act={act} />}
      <p className="border-t border-line pt-3 text-xs text-muted">{rules}</p>
    </section>
  );
}
