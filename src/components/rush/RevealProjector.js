"use client";

import RusheePhoto from "./RusheePhoto";
import useTileGrid from "./useTileGrid";
import { bidResult, fullName, inCloudResult, inCloudState, pledgeClassTitle, plural, progressText } from "./revealText";
import { factsLine } from "./voteText";

const label = "font-display uppercase tracking-[0.2em] text-gold-light";

function Hidden() {
  return (
    <div aria-hidden className="flex items-center gap-[1.4vh]">
      {[0, 1, 2].map((i) => (
        <span key={i} className="h-[1.6vh] w-[1.6vh] rounded-full bg-paper/25" />
      ))}
    </div>
  );
}

function Tiles({ rushees, gapVh = 2.4, maxVh = 40, tone = "dark", ring = false }) {
  const [ref, { columns, tile }] = useTileGrid(rushees.length, { gapVh, captionVh: 5.4, maxVh });
  const caption = tone === "gold" ? "text-gold-light" : "text-paper/90";
  return (
    <div ref={ref} className="min-h-0 flex-1 overflow-hidden">
      {tile > 0 && (
        <ul className="grid h-full content-center justify-center" style={{ gridTemplateColumns: `repeat(${columns}, ${tile}px)`, gap: `${gapVh}vh` }}>
          {rushees.map((r) => (
            <li key={r.id} className="min-w-0 text-center">
              <RusheePhoto rushee={r} eager className={`aspect-[4/5] w-full rounded-[2vh] text-[4vh] ${ring ? "ring-[0.5vh] ring-inset ring-gold-bright/80" : ""}`} />
              <p className={`mt-[0.8vh] truncate leading-tight ${caption}`} style={{ fontSize: `min(${Math.round(tile * 0.12)}px, 3.2vh)` }}>
                {fullName(r)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BidStep({ reveal }) {
  const { rushee, shown, passed } = reveal;
  const facts = [factsLine(rushee), rushee.pronouns].filter(Boolean).join(" · ");
  let result = <Hidden />;
  if (shown) {
    result = passed ? (
      <p className="whitespace-nowrap font-display text-[min(12vh,5.2vw)] uppercase leading-none tracking-[0.05em] text-gold-bright motion-safe:animate-reveal">Bid extended</p>
    ) : (
      <p className="whitespace-nowrap font-display text-[min(9vh,4.4vw)] uppercase leading-none tracking-[0.1em] text-paper/55 motion-safe:animate-reveal">No bid</p>
    );
  }
  return (
    <div className="mx-auto grid min-h-0 w-full max-w-[min(100%,180vh)] flex-1 grid-cols-[auto_minmax(0,1fr)] items-center gap-[5vw]">
      <RusheePhoto
        key={rushee.id}
        rushee={rushee}
        eager
        className={`aspect-[4/5] h-[min(66vh,38vw)] w-auto rounded-[3.5vh] text-[12vh] ${shown && passed ? "ring-[0.8vh] ring-gold-bright/80" : ""}`}
      />
      <div className="min-w-0">
        <p className={`${label} text-[clamp(0.8rem,2.6vh,1.6rem)]`}>Bid vote</p>
        <p className="mt-[1.6vh] break-words font-display text-[clamp(2rem,10.5vh,9rem)] uppercase leading-[0.95] tracking-[0.03em] text-paper">
          {rushee.firstName}
          <br />
          {rushee.lastName}
        </p>
        {facts && <p className="mt-[2.4vh] text-[clamp(1rem,3.4vh,2.6rem)] leading-snug text-paper/75">{facts}</p>}
        <div className="mt-[4.5vh] flex min-h-[16vh] items-center border-t border-paper/15 pt-[3.5vh]" aria-live="polite">
          {result}
        </div>
      </div>
    </div>
  );
}

function InCloudStep({ reveal, ballot, headcount }) {
  const { rushees, status, shown, passed } = reveal;
  const live = ballot?.kind === "inCloud" ? ballot : null;
  let state;
  if (shown) {
    state = (
      <p className={`font-display uppercase leading-none motion-safe:animate-reveal ${passed ? "text-[min(7vh,4.4vw)] tracking-[0.05em] text-gold-bright" : "text-[min(5.6vh,3.6vw)] tracking-[0.1em] text-paper/55"}`}>
        {inCloudResult(passed)}
      </p>
    );
  } else {
    state = <p className="font-display text-[min(4.6vh,3vw)] uppercase leading-none tracking-[0.1em] text-paper">{inCloudState(status, live, headcount)}</p>;
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="pb-[3.5vh] text-center">
        <p className={`${label} text-[clamp(0.8rem,2.6vh,1.6rem)]`}>In cloud · {plural(rushees.length, "rushee")}</p>
        <p className="mt-[1.2vh] text-[clamp(1rem,3.2vh,2.4rem)] leading-snug text-paper/75">{reveal.motionText}</p>
        <div className="mt-[2.6vh] flex min-h-[7vh] items-center justify-center" aria-live="polite">
          {state}
        </div>
      </div>
      {rushees.length ? <Tiles rushees={rushees} ring={shown && passed} /> : <p className="m-auto text-[3.6vh] text-paper/60">Nobody is in the In cloud.</p>}
    </div>
  );
}

function PledgeClassStep({ reveal }) {
  const { title, shown, rushees } = reveal;
  if (!shown) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <p className={`${label} text-[3vh]`}>ΑΚΨ</p>
        <p className="mt-[3vh] font-display text-[clamp(2.4rem,11vh,10rem)] uppercase leading-[0.95] tracking-[0.05em] text-paper">{pledgeClassTitle(title)}</p>
      </div>
    );
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col motion-safe:animate-reveal">
      <div className="pb-[3vh] text-center">
        <p className="font-display text-[clamp(1.8rem,7.4vh,6.5rem)] uppercase leading-none tracking-[0.06em] text-gold-bright">{pledgeClassTitle(title)}</p>
        <p className="mt-[1.4vh] text-[clamp(0.9rem,2.8vh,2.2rem)] text-paper/70">{rushees.length ? `Welcome, ${plural(rushees.length, "new pledge")}.` : "No bids this season."}</p>
      </div>
      {rushees.length > 0 && <Tiles rushees={rushees} tone="gold" gapVh={2} maxVh={44} ring />}
    </div>
  );
}

export default function RevealProjector({ reveal, ballot, headcount }) {
  const share = ((reveal.step + 1) / reveal.total) * 100;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {reveal.kind === "bid" && <BidStep reveal={reveal} />}
      {reveal.kind === "inCloud" && <InCloudStep reveal={reveal} ballot={ballot} headcount={headcount} />}
      {reveal.kind === "pledgeClass" && <PledgeClassStep reveal={reveal} />}
      <div className="flex items-center gap-[2vw] pt-[3vh]">
        <div className="h-[0.5vh] flex-1 overflow-hidden rounded-full bg-paper/10">
          <div className="h-full rounded-full bg-gold/70 transition-[width] duration-500" style={{ width: `${share}%` }} />
        </div>
        <p className="font-display text-[clamp(0.8rem,2.4vh,1.5rem)] uppercase tabular-nums tracking-[0.2em] text-paper/60">{progressText(reveal)}</p>
      </div>
    </div>
  );
}
