"use client";

import { useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import CommentList from "./CommentList";
import ScoreAverages from "./ScoreAverages";

const title = "font-display text-sm uppercase tracking-[0.18em] text-ink";
const label = "font-display text-xs uppercase tracking-[0.16em] text-ink";
const empty = "text-sm text-muted";

const sectionCount = (notes) => notes.bidcom.reduce((n, group) => n + group.sections.length, 0);

export function Bidcom({ notes }) {
  if (!notes.bidcom.length) return <p className={empty}>No bid committee notes for this rushee yet.</p>;
  return (
    <div className="space-y-6">
      {notes.bidcom.map((group) => (
        <section key={group.stage.key} className="space-y-3">
          <h3 className="font-display text-xs uppercase tracking-[0.18em] text-muted">{group.stage.label}</h3>
          {group.sections.map((s) => (
            <div key={s.key} className="space-y-1.5">
              <p className={label}>{s.label}</p>
              <p className="whitespace-pre-line break-words rounded-2xl border border-line bg-mist/60 px-4 py-3 text-[0.95rem] leading-relaxed text-ink-soft">{s.value}</p>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function Comments({ season, notes }) {
  return (
    <div className="space-y-5">
      <ScoreAverages scores={notes.scores} />
      {notes.comments.length ? <CommentList season={season} comments={notes.comments} /> : <p className={empty}>No comments on this rushee yet.</p>}
    </div>
  );
}

function Fold({ heading, children, className = "" }) {
  return (
    <details className={`group rounded-[24px] border border-line bg-paper ${className}`}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className={title}>{heading}</span>
        <ChevronDownIcon className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="border-t border-line px-4 pb-4 pt-4">{children}</div>
    </details>
  );
}

export function NotesStack({ season, notes, className = "" }) {
  return (
    <div className={`space-y-3 ${className}`}>
      {notes.bidcom && (
        <Fold heading={`Bid committee notes${sectionCount(notes) ? ` (${sectionCount(notes)})` : ""}`}>
          <Bidcom notes={notes} />
        </Fold>
      )}
      {notes.comments && (
        <Fold heading={`Comments (${notes.comments.length})`}>
          <Comments season={season} notes={notes} />
        </Fold>
      )}
    </div>
  );
}

function Tabs({ season, notes, bodyClassName = "" }) {
  const tabs = [
    notes.bidcom && { key: "bidcom", label: "Bid committee notes" },
    notes.comments && { key: "comments", label: `Comments (${notes.comments.length})` },
  ].filter(Boolean);
  const [picked, setPicked] = useState("bidcom");
  const tab = tabs.some((t) => t.key === picked) ? picked : tabs[0].key;
  return (
    <div className="flex min-h-0 flex-col">
      <div role="tablist" aria-label="Notes" className={`grid shrink-0 gap-1 rounded-full bg-mist p-1 ${tabs.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setPicked(t.key)}
            className={`min-h-10 truncate rounded-full px-3 text-sm transition-colors ${tab === t.key ? "bg-navy text-paper shadow" : "text-ink-soft hover:text-ink"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className={`mt-4 min-h-0 ${bodyClassName}`}>
        {tab === "bidcom" ? <Bidcom notes={notes} /> : <Comments season={season} notes={notes} />}
      </div>
    </div>
  );
}

export function NotesPanel({ season, notes, className = "" }) {
  return (
    <section className={`flex min-h-0 flex-col rounded-[28px] border border-line bg-paper p-4 sm:p-5 ${className}`}>
      <h2 className={`${title} mb-3 shrink-0`}>Deliberation notes</h2>
      <Tabs season={season} notes={notes} bodyClassName="flex-1 overflow-y-auto overscroll-contain pr-1" />
    </section>
  );
}

export function NotesFold({ season, notes, className = "" }) {
  return (
    <Fold heading="Deliberation notes" className={className}>
      <Tabs season={season} notes={notes} bodyClassName="max-h-[60vh] overflow-y-auto overscroll-contain pr-1" />
    </Fold>
  );
}
