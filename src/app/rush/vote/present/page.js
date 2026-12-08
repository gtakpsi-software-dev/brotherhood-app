"use client";

import { useCallback, useEffect, useState } from "react";
import { rushAPI } from "@/lib/api";
import ProtectedRoute from "@/components/ProtectedRoute";
import Countdown from "@/components/rush/Countdown";
import AttendanceBadges, { ColumnBadge } from "@/components/rush/FloorBadges";
import LiveGate from "@/components/rush/LiveGate";
import RusheePhoto from "@/components/rush/RusheePhoto";
import ScoreAverages from "@/components/rush/ScoreAverages";
import usePoll from "@/components/rush/usePoll";
import useVoteState from "@/components/rush/useVoteState";
import { factsLine } from "@/components/rush/voteText";

const RUN_ONLY = { title: "Presenter view", description: "Only the vote runner can open the projector screen." };
const SUMMARY_POLL_MS = 15000;
const label = "font-display uppercase tracking-[0.18em] text-gold-light";
const panel = "rounded-[3vh] bg-paper/[0.06] px-[2.4vw]";
const card = `self-center py-[4.5vh] ${panel}`;
const figure = "font-sans font-medium leading-none tabular-nums text-paper";

function useSummary(floorId) {
  const [summary, setSummary] = useState({ floorId: null, sections: [] });

  const load = useCallback(async () => {
    try {
      const { data } = await rushAPI.votePresent();
      setSummary(data.data);
    } catch {}
  }, []);

  useEffect(() => {
    if (floorId) load();
  }, [floorId, load]);
  usePoll(load, SUMMARY_POLL_MS, Boolean(floorId));

  return summary.floorId === floorId ? summary.sections : [];
}

function Centered({ title, children }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center">
      <p className="font-display text-[9vh] uppercase leading-none tracking-[0.08em] text-paper">{title}</p>
      {children && <p className="mt-[3vh] text-[3.6vh] text-paper/75">{children}</p>}
    </div>
  );
}

function Status({ ballot, skew }) {
  if (!ballot) return <p className={`${label} text-center text-[2.6vh]`}>On the floor</p>;
  if (ballot.status === "discussion") {
    return (
      <Countdown
        timer={ballot.timer}
        skew={skew}
        tone="dark"
        labelClassName="font-display text-[2.6vh]"
        digitsClassName="mt-[2vh] text-[10vh]"
        barClassName="mt-[2.6vh] h-[0.7vh]"
      />
    );
  }
  return (
    <div className="text-center">
      <p className={`${label} text-[2.6vh]`}>Voting open</p>
      <p className={`mt-[2vh] text-[10vh] ${figure}`}>{ballot.votesIn}</p>
      <p className="mt-[1.4vh] text-[2.6vh] text-paper/70">{ballot.votesIn === 1 ? "vote" : "votes"} in</p>
    </div>
  );
}

function Summary({ sections }) {
  if (!sections.length) return null;
  return (
    <div className="mt-[3.5vh] min-h-0 flex-1 space-y-[2.5vh] overflow-hidden border-t border-paper/20 pt-[3vh] [mask-image:linear-gradient(to_bottom,black_85%,transparent)]">
      {sections.map((s) => (
        <section key={s.key}>
          <p className={`${label} text-[2.2vh]`}>{s.label}</p>
          <p className="mt-[0.8vh] whitespace-pre-line text-[3vh] leading-snug text-paper/90">{s.value}</p>
        </section>
      ))}
    </div>
  );
}

function OnFloor({ floor, scores, attendance, ballot, skew, sections }) {
  const facts = [factsLine(floor), floor.pronouns].filter(Boolean).join(" · ");
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[auto_minmax(0,1fr)_25vw] items-stretch gap-[3vw]">
      <RusheePhoto rushee={floor} eager className="aspect-[4/5] h-[50vh] self-center rounded-[3vh] text-[12vh]" />
      <div className={`flex min-h-0 flex-col ${sections.length ? "" : "justify-center"}`}>
        <p className="break-words font-display text-[7vh] uppercase leading-[0.95] tracking-[0.03em] text-paper">
          {floor.firstName} {floor.lastName}
        </p>
        {facts && <p className="mt-[1.8vh] text-[3.2vh] text-paper/85">{facts}</p>}
        <Summary sections={sections} />
      </div>
      <div className="flex min-h-0 flex-col gap-[2.8vh] overflow-hidden">
        <div className={`py-[3.2vh] ${panel}`}>
          <Status ballot={ballot} skew={skew} />
        </div>
        <ColumnBadge column={floor.column} size="screen" tone="dark" />
        <ScoreAverages scores={scores} size="screen" tone="dark" />
        <AttendanceBadges attendance={attendance} size="screen" tone="dark" />
      </div>
    </div>
  );
}

function Motion({ ballot, skew }) {
  const title = ballot.subject.type === "group" ? `In cloud · ${ballot.subject.count} ${ballot.subject.count === 1 ? "rushee" : "rushees"}` : ballot.motionText;
  return (
    <div className="grid flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-[4vw]">
      <p className="font-display text-[8vh] uppercase leading-tight tracking-[0.06em] text-paper">{title}</p>
      <div className={`w-[26vw] ${card}`}>
        <Status ballot={ballot} skew={skew} />
      </div>
    </div>
  );
}

function Stage({ state, skew, sections }) {
  const { floor, scores, attendance, ballot, lastClosed, revealStarted } = state;
  if (floor) return <OnFloor floor={floor} scores={scores} attendance={attendance} ballot={ballot?.kind === "bid" ? ballot : null} skew={skew} sections={sections} />;
  if (ballot) return <Motion ballot={ballot} skew={skew} />;
  if (lastClosed) return <Centered title="Vote closed">Results are sealed until the end.</Centered>;
  if (revealStarted) return <Centered title="Reading results" />;
  return <Centered title="Waiting for the next rushee" />;
}

function Presenter({ live }) {
  const { state, error, skew } = useVoteState();
  const sections = useSummary(state?.floor?.id || null);
  const [full, setFull] = useState(false);

  useEffect(() => {
    const sync = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const goFull = () => document.documentElement.requestFullscreen?.().catch(() => {});

  return (
    <div className="flex h-full flex-col bg-navy-deep px-[4vw] py-[4vh] text-paper">
      <header className="flex items-center justify-between gap-[2vw] pb-[3vh]">
        <p className="font-display text-[2.6vh] uppercase tracking-[0.2em] text-paper/70">
          <span className="text-gold-light">ΑΚΨ</span> · {live.season.name} · Bid vote
        </p>
        {!full && (
          <button type="button" onClick={goFull} className="rounded-full border border-paper/30 px-4 py-2 text-xs uppercase tracking-[0.16em] text-paper/70 hover:text-paper">
            Full screen
          </button>
        )}
      </header>
      {state ? <Stage state={state} skew={skew} sections={sections} /> : <Centered title={error ? "Reconnecting" : "Loading"} />}
      {state && error && <p className="pt-[2vh] text-[2vh] text-paper/60">{error}</p>}
    </div>
  );
}

export default function PresentPage() {
  return (
    <div className="fixed inset-0 z-[60] overflow-hidden bg-mist">
      <ProtectedRoute role="brother">
        <LiveGate permission="rush.vote.run" denied={RUN_ONLY}>{(live) => <Presenter live={live} />}</LiveGate>
      </ProtectedRoute>
    </div>
  );
}
