"use client";

import { rushAPI } from "@/lib/api";
import ReleaseRow from "./ReleaseRow";
import { card, sectionTitle } from "./seasonText";

const BEFORE_VOTE = [
  {
    key: "comments",
    title: "Rush comments",
    text: {
      off: "Hidden from other brothers",
      action: "Release rush comments",
      confirm: "Every brother will see every comment and rating on each rushee's page and during the bid vote, with who wrote it.",
      confirmHide: "Brothers go back to the setting on the Comments tab.",
      released: "Every brother can see rush comments now.",
      hidden: "Rush comments are hidden again.",
    },
  },
  {
    key: "bidcom",
    title: "Bid comm notes",
    text: {
      off: "Only bid committee sees them",
      action: "Release bid comm notes",
      confirm: "Every brother will see bid committee's notes on each rushee's page and during the bid vote. Room votes and invite reasons stay with bid committee.",
      confirmHide: "Only bid committee will see the notes again.",
      released: "Every brother can see bid comm notes now.",
      hidden: "Bid comm notes are back to bid committee only.",
    },
  },
  {
    key: "names",
    title: "Names and photos",
    text: {
      on: "Shown since",
      off: "Bid committee sees codes like R-07",
      action: "Show names to bid committee",
      go: "Show names",
      undo: "Hide names",
      confirm: "Bid committee and the sorting board will show names, photos and majors instead of codes only.",
      confirmHide: "Bid committee and the sorting board go back to codes.",
      released: "Bid committee can see names now.",
      hidden: "Names are hidden from bid committee again.",
    },
  },
];

export default function BeforeVote({ season, onSaved }) {
  return (
    <section className={`${card} space-y-4`}>
      <div>
        <h3 className={sectionTitle}>Before the bid vote</h3>
        <p className="mt-1 text-xs text-muted">Open these up once bid committee is done, so brothers can read each rushee&apos;s page before voting. Each one is separate, and you can take it back.</p>
      </div>
      <ul className="space-y-2.5">
        {BEFORE_VOTE.map((row) => (
          <ReleaseRow
            key={`${row.key}-${season.releases?.[row.key]}`}
            season={season}
            title={row.title}
            releasedAt={season.releases?.[row.key]}
            text={row.text}
            call={(on) => rushAPI.updateReleases(season.id, { [row.key]: on })}
            onSaved={onSaved}
          />
        ))}
      </ul>
    </section>
  );
}
