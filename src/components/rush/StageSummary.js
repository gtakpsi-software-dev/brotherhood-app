"use client";

import { useState } from "react";
import Notice from "@/components/ui/Notice";
import InviteMark from "./InviteMark";
import SummarySection from "./SummarySection";
import { timeIn } from "./rushFormat";

const heading = "font-display text-sm uppercase tracking-[0.18em] text-ink";
const label = "font-display text-xs uppercase tracking-[0.16em] text-ink";

const dayOf = (date) => new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

const filled = (sections, stage) => sections.filter((s) => s.stage === stage && !s.invite && s.value.trim()).length;
const written = (sections, stage) => sections.filter((s) => s.stage === stage && !s.invite).length;

function InviteSection({ code, section, invites, onInvites }) {
  const mark = invites?.[section.invite];
  if (!mark) return null;
  return (
    <div className="space-y-2 rounded-[20px] border border-gold/40 bg-gold-soft/30 p-3">
      <p className={label}>{section.label}</p>
      <InviteMark key={`${section.invite}-${mark.reason}`} stage={section.invite} code={code} mark={mark} multiline onSaved={(saved) => onInvites(saved.invites)} />
    </div>
  );
}

function Retired({ section }) {
  return (
    <div className="space-y-1.5">
      <p className={label}>
        {section.label} <span className="font-sans text-[0.7rem] normal-case tracking-normal text-muted">· earlier section, read only</span>
      </p>
      <p className="whitespace-pre-line rounded-2xl border border-line bg-mist/60 px-4 py-3 text-[0.95rem] leading-relaxed text-ink-soft">{section.value}</p>
    </div>
  );
}

function Results({ season, results }) {
  if (!results.length) return null;
  return (
    <div className="space-y-2 border-t border-line pt-4">
      <p className={label}>Quick votes</p>
      <ul className="space-y-1.5">
        {results.map((r) => (
          <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-3 rounded-2xl bg-mist/70 px-3 py-2 text-sm">
            <span className="font-semibold text-ink">{r.text}</span>
            <span className="text-xs text-muted">
              {r.groupLabel} · {dayOf(r.date)}, {timeIn(season, r.at)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function StageSummary({ season, code, review, now, error, onReview, onInvites }) {
  const [picked, setPicked] = useState(null);
  const stage = picked || review.currentStage;
  const sections = review.sections.filter((s) => s.stage === stage);
  const results = review.quickResults.filter((r) => r.stage === stage).reverse();

  return (
    <section className="space-y-5 rounded-[28px] border border-line bg-paper p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={heading}>Shared summary</h2>
        <span className="text-xs text-muted">Live</span>
      </div>
      <div role="tablist" aria-label="Stage" className="grid grid-cols-3 gap-1 rounded-full bg-mist p-1">
        {review.stages.map((s) => {
          const on = s.key === stage;
          const count = filled(review.sections, s.key);
          return (
            <button
              key={s.key}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setPicked(s.key)}
              className={`flex min-h-10 flex-col items-center justify-center rounded-full px-2 text-xs leading-tight transition-colors sm:flex-row sm:gap-1.5 sm:text-sm ${on ? "bg-navy text-paper shadow" : "text-ink-soft hover:text-ink"}`}
            >
              <span className="truncate">{s.label}</span>
              <span className={`text-[0.7rem] ${on ? "text-gold-light" : "text-muted"}`}>
                {count}/{written(review.sections, s.key)}
                {s.key === review.currentStage && " · now"}
              </span>
            </button>
          );
        })}
      </div>
      <Notice tone="error">{error}</Notice>
      {sections.length ? (
        sections.map((section) => {
          if (section.invite) return <InviteSection key={section.key} code={code} section={section} invites={review.invites} onInvites={onInvites} />;
          if (section.retired) return <Retired key={section.key} section={section} />;
          return <SummarySection key={section.key} code={code} section={section} now={now} onReview={onReview} />;
        })
      ) : (
        <p className="text-sm text-muted">No sections for this stage. Admins can add them in rush admin.</p>
      )}
      <Results season={season} results={results} />
    </section>
  );
}
