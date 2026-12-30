"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { SpeakerWaveIcon, SpeakerXMarkIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import ProtectedRoute from "@/components/ProtectedRoute";
import Countdown from "@/components/rush/Countdown";
import AttendanceBadges from "@/components/rush/FloorBadges";
import LiveGate from "@/components/rush/LiveGate";
import MidStamp from "@/components/rush/MidStamp";
import RevealProjector from "@/components/rush/RevealProjector";
import RusheePhoto from "@/components/rush/RusheePhoto";
import ScoreAverages from "@/components/rush/ScoreAverages";
import useChime, { useTimerEnd } from "@/components/rush/useChime";
import usePoll from "@/components/rush/usePoll";
import useVoteState from "@/components/rush/useVoteState";
import { COLUMN_LABEL, factsLine, votesLabel } from "@/components/rush/voteText";

const RUN_ONLY = { title: "Presenter view", description: "Only the vote runner can open the projector screen." };
const SUMMARY_POLL_MS = 15000;
const label = "font-display uppercase tracking-[0.18em] text-gold-light";
const panel = "rounded-[3vh] bg-paper/[0.06] px-[2.4vw]";
const card = `self-center py-[4.5vh] ${panel}`;
const figure = "font-sans font-medium leading-none tabular-nums text-paper";

const EMPTY = { stage: null, sections: [] };
const FLASH_MS = 1900;

const phaseOf = ({ floor, progress, ballot, reveal }) => {
  if (reveal) return null;
  if (ballot?.kind === "inCloud") return "In cloud vote";
  if (ballot && ballot.kind !== "bid") return "Motion";
  if (!floor) return null;
  const cloud = COLUMN_LABEL[floor.column] || floor.column;
  if (progress?.total) return `${cloud} · ${progress.position} of ${progress.total}`;
  return floor.column === "VOTED_ON" ? `${cloud} · re-vote` : cloud;
};

function useSummary(floorId) {
  const [summary, setSummary] = useState({ floorId: null, ...EMPTY });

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

  return summary.floorId === floorId ? summary : EMPTY;
}

const weight = (section) => 60 + section.value.length;

const balance = (sections) => {
  const columns = [[], []];
  const load = [0, 0];
  sections.forEach((section) => {
    const target = load[0] <= load[1] ? 0 : 1;
    columns[target].push(section);
    load[target] += weight(section);
  });
  return columns.filter((c) => c.length);
};

function Centered({ title, children }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center text-center">
      <p className="font-display text-[9vh] uppercase leading-none tracking-[0.08em] text-paper">{title}</p>
      {children && <p className="mt-[3vh] text-[3.6vh] text-paper/75">{children}</p>}
    </div>
  );
}

function Status({ ballot, headcount, skew, flash }) {
  if (!ballot) return <p className={`${label} text-center text-[2.6vh]`}>On the floor</p>;
  if (ballot.status === "discussion") {
    return (
      <Countdown
        timer={ballot.timer}
        skew={skew}
        tone="dark"
        labelClassName="font-display text-[2.6vh]"
        digitsClassName={`mt-[2vh] text-[10vh] ${flash ? "animate-flash motion-reduce:animate-none" : ""}`}
        barClassName="mt-[2.6vh] h-[0.7vh]"
      />
    );
  }
  return (
    <div className="text-center">
      <p className={`${label} text-[2.6vh]`}>Voting open</p>
      <p className={`mt-[2vh] text-[10vh] ${figure}`}>{ballot.votesIn}</p>
      <p className="mt-[1.4vh] text-[2.6vh] text-paper/70">{votesLabel(ballot.votesIn, headcount)}</p>
    </div>
  );
}

const FIT_STEP = 0.05;
const FIT_MIN = 0.6;
const FIT_MAX = 1.25;

function useFit(content) {
  const ref = useRef(null);
  const [scale, setScale] = useState(FIT_MAX);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    setScale(FIT_MAX);
    const el = ref.current;
    const recheck = () => setTick((n) => n + 1);
    const reset = () => setScale(FIT_MAX);
    const observer = new ResizeObserver(recheck);
    if (el) [...el.children].forEach((child) => observer.observe(child));
    document.fonts?.ready.then(recheck);
    window.addEventListener("resize", reset);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", reset);
    };
  }, [content]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && el.scrollHeight > el.clientHeight + 1 && scale > FIT_MIN) setScale((current) => Math.max(FIT_MIN, current - FIT_STEP));
  }, [scale, content, tick]);

  return [ref, scale];
}

function Summary({ summary }) {
  const { stage, sections } = summary;
  const [ref, scale] = useFit(sections);
  const size = (value) => ({ fontSize: `calc(${scale} * ${value})` });
  return (
    <section className={`flex min-h-0 flex-col py-[3vh] ${panel}`}>
      <p className={`${label} text-[clamp(0.75rem,2vh,1.4rem)]`}>{stage ? `Bid committee · ${stage.label}` : "Bid committee"}</p>
      {sections.length ? (
        <div ref={ref} className="mt-[2.4vh] grid min-h-0 flex-1 auto-cols-fr grid-flow-col gap-[2.4vw] overflow-hidden">
          {balance(sections).map((column, index) => (
            <div key={index} className="min-w-0 space-y-[2.2vh]">
              {column.map((s) => (
                <div key={s.key}>
                  <p className="font-display uppercase tracking-[0.16em] text-paper/60" style={size("clamp(0.7rem, 1.8vh, 1.25rem)")}>{s.label}</p>
                  <p className="mt-[0.6vh] whitespace-pre-line break-words leading-snug text-paper/95" style={size("clamp(0.95rem, 3vh, 2.3rem)")}>{s.value}</p>
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-[2.4vh] text-[clamp(0.95rem,2.6vh,2rem)] text-paper/55">{summary.hidden ? "Bid committee's notes haven't been released." : "No bid committee notes for this rushee yet."}</p>
      )}
    </section>
  );
}

function OnFloor({ floor, scores, attendance, ballot, headcount, skew, summary, flash }) {
  const facts = [factsLine(floor), floor.pronouns].filter(Boolean).join(" · ");
  return (
    <div className="grid min-h-0 flex-1 grid-cols-[min(22vw,36vh)_minmax(0,1fr)_min(24vw,42vh)] gap-[2.2vw]">
      <div className="flex min-h-0 min-w-0 flex-col">
        <RusheePhoto rushee={floor} eager className="aspect-[4/5] w-full rounded-[3vh] text-[10vh]" />
        <p className="mt-[2.4vh] break-words font-display text-[clamp(1.5rem,5.4vh,4.6rem)] uppercase leading-[0.95] tracking-[0.03em] text-paper">
          {floor.firstName} {floor.lastName}
        </p>
        {facts && <p className="mt-[1.4vh] text-[clamp(0.9rem,2.6vh,2rem)] leading-snug text-paper/80">{facts}</p>}
      </div>
      <Summary summary={summary} />
      <div className="flex min-h-0 min-w-0 flex-col gap-[1.8vh]">
        <div className={`py-[2.6vh] ${panel}`}>
          <Status ballot={ballot} headcount={headcount} skew={skew} flash={flash} />
        </div>
        <div className={`min-h-0 flex-1 space-y-[1.8vh] overflow-hidden py-[2.2vh] ${panel}`}>
          <ScoreAverages scores={scores} size="screen" tone="dark" />
          <AttendanceBadges attendance={attendance} size="screen" tone="dark" className="border-t border-paper/15 pt-[1.8vh]" />
        </div>
      </div>
    </div>
  );
}

function Motion({ ballot, headcount, skew, flash }) {
  const title = ballot.subject.type === "group" ? `In cloud · ${ballot.subject.count} ${ballot.subject.count === 1 ? "rushee" : "rushees"}` : ballot.motionText;
  return (
    <div className="grid flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-[4vw]">
      <p className="font-display text-[8vh] uppercase leading-tight tracking-[0.06em] text-paper">{title}</p>
      <div className={`w-[26vw] ${card}`}>
        <Status ballot={ballot} headcount={headcount} skew={skew} flash={flash} />
      </div>
    </div>
  );
}

function Stage({ state, skew, summary, flash }) {
  const { floor, scores, attendance, ballot, lastClosed, revealStarted, reveal, headcount } = state;
  if (floor) {
    return <OnFloor floor={floor} scores={state.released?.comments ? scores : null} attendance={attendance} ballot={ballot?.kind === "bid" ? ballot : null} headcount={headcount} skew={skew} summary={summary} flash={flash} />;
  }
  if (ballot && !(reveal && ballot.kind === "inCloud")) return <Motion ballot={ballot} headcount={headcount} skew={skew} flash={flash} />;
  if (reveal) return <RevealProjector reveal={reveal} ballot={ballot} headcount={headcount} />;
  if (lastClosed) return <Centered title="Vote closed">Results are sealed until the end.</Centered>;
  if (revealStarted) return <Centered title="Reading results" />;
  return <Centered title="Waiting for the next rushee" />;
}

function Presenter({ live }) {
  const { state, error, skew } = useVoteState();
  const summary = useSummary(state?.floor?.id || null);
  const [full, setFull] = useState(false);
  const [flash, setFlash] = useState(false);
  const chime = useChime();
  const flashTimer = useRef(null);
  const discussion = state?.ballot?.status === "discussion" ? state.ballot.timer : null;

  useTimerEnd(discussion, skew, () => {
    chime.play();
    setFlash(true);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(false), FLASH_MS);
  });
  useEffect(() => () => clearTimeout(flashTimer.current), []);

  useEffect(() => {
    const sync = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const goFull = () => {
    chime.enable();
    document.documentElement.requestFullscreen?.().catch(() => {});
  };
  const phase = state ? phaseOf(state) : null;
  const control = "flex items-center gap-1.5 rounded-full border border-paper/30 px-4 py-2 text-xs uppercase tracking-[0.16em] text-paper/70 hover:text-paper";

  return (
    <div className="flex h-full flex-col bg-navy-deep px-[4vw] py-[4vh] text-paper">
      <header className="flex items-center justify-between gap-[2vw] pb-[3vh]">
        <p className="font-display text-[2.6vh] uppercase tracking-[0.2em] text-paper/70">
          <span className="text-gold-light">ΑΚΨ</span> · {live.season.name} · {state?.reveal ? "Results" : "Bid vote"}
        </p>
        <div className="flex items-center gap-[1.4vw]">
          {phase && <p className="font-display text-[2.6vh] uppercase tracking-[0.2em] text-gold-light">{phase}</p>}
          {!full && (
            <>
              <button type="button" onClick={chime.toggle} aria-pressed={chime.on} className={control}>
                {chime.on ? <SpeakerWaveIcon className="h-4 w-4" aria-hidden /> : <SpeakerXMarkIcon className="h-4 w-4" aria-hidden />}
                {chime.on ? "Sound on" : "Sound off"}
              </button>
              <button type="button" onClick={goFull} className={control}>
                Full screen
              </button>
            </>
          )}
        </div>
      </header>
      {state ? <Stage state={state} skew={skew} summary={summary} flash={flash} /> : <Centered title={error ? "Reconnecting" : "Loading"} />}
      <MidStamp lastMid={state?.lastMid} skew={skew} size="screen" />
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
