"use client";

import { ChevronDownIcon } from "@heroicons/react/24/outline";
import Notice from "@/components/ui/Notice";
import InviteMark, { InviteChip, InviteRead } from "./InviteMark";
import SummarySection from "./SummarySection";
import { timeIn } from "./rushFormat";

const heading = "font-display text-sm uppercase tracking-[0.18em] text-ink";
const label = "font-display text-xs uppercase tracking-[0.16em] text-ink";

const dayOf = (date) => new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });

const filled = (sections, stage) => sections.filter((s) => s.stage === stage && !s.invite && s.value.trim()).length;
const written = (sections, stage) => sections.filter((s) => s.stage === stage && !s.invite).length;

function InviteSection({ code, section, invites, canWrite, onInvites }) {
  const mark = invites?.[section.invite];
  if (!mark) return null;
  return (
    <div className="space-y-2 rounded-[20px] border border-gold/40 bg-gold-soft/30 p-3">
      <p className={label}>{section.label}</p>
      {canWrite ? (
        <InviteMark key={`${section.invite}-${mark.reason}`} stage={section.invite} code={code} mark={mark} multiline onSaved={(saved) => onInvites(saved.invites)} />
      ) : (
        <InviteRead stage={section.invite} mark={mark} />
      )}
    </div>
  );
}

const typingIn = (section, now) => Boolean(section.holder) && new Date(section.holder.until).getTime() > now;

function ReadSection({ section, now }) {
  const { holder, updatedBy } = section;
  const typing = typingIn(section, now);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <p className={label}>{section.label}</p>
        <span className={`text-right text-xs ${typing ? "text-gold-deep" : "text-muted"}`} aria-live="polite">
          {typing ? `${holder.name} is typing` : updatedBy && `Last edit by ${updatedBy.name}`}
        </span>
      </div>
      <p className={`whitespace-pre-line rounded-2xl border border-line bg-mist/60 px-4 py-3 text-[0.95rem] leading-relaxed ${section.value ? "text-ink-soft" : "text-muted"}`}>
        {section.value || "Nothing yet."}
      </p>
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

function Earlier({ season, stage, review }) {
  const notes = review.sections.filter((s) => s.stage === stage.key && !s.invite && s.value.trim());
  const invites = review.sections.filter((s) => s.stage === stage.key && s.invite && review.invites?.[s.invite]);
  const results = review.quickResults.filter((r) => r.stage === stage.key).reverse();
  const empty = !notes.length && !invites.length && !results.length;
  return (
    <details className="group rounded-[22px] border border-line bg-mist/50 px-3 py-2.5 sm:px-4">
      <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-3">
        <span className={label}>{stage.label} notes</span>
        <ChevronDownIcon className="h-4 w-4 text-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-3 pb-1.5 pt-2">
        {empty && <p className="text-sm text-muted">No notes from this stage.</p>}
        {notes.map((section) => (
          <div key={section.key} className="space-y-0.5">
            <p className="text-xs font-semibold text-ink">{section.label}</p>
            <p className="whitespace-pre-line text-[0.95rem] leading-relaxed text-ink-soft">{section.value}</p>
          </div>
        ))}
        {invites.map((section) => {
          const mark = review.invites[section.invite];
          return (
            <div key={section.key} className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-semibold text-ink">{section.label}</p>
                <InviteChip stage={section.invite} mark={mark} />
              </div>
              {mark.reason && <p className="whitespace-pre-line text-[0.95rem] leading-relaxed text-ink-soft">{mark.reason}</p>}
            </div>
          );
        })}
        {results.length > 0 && (
          <ul className="space-y-1">
            {results.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span className="font-semibold text-ink">{r.text}</span>
                <span className="text-xs text-muted">
                  {r.groupLabel} · {dayOf(r.date)}, {timeIn(season, r.at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

export default function StageSummary({ season, code, review, now, error, canWrite, blind, onReview, onInvites }) {
  const stage = review.currentStage;
  const current = review.stages.find((s) => s.key === stage);
  const earlier = review.stages.filter((s) => s.key !== stage);
  const sections = review.sections.filter((s) => s.stage === stage && (!s.invite || s.invite === review.stageInvite));
  const results = review.quickResults.filter((r) => r.stage === stage).reverse();
  const blank = canWrite ? [] : sections.filter((s) => !s.invite && !s.value.trim() && !typingIn(s, now));
  const shown = sections.filter((s) => !blank.includes(s));

  return (
    <section className="space-y-5 rounded-[28px] border border-line bg-paper p-4 sm:p-5">
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <h2 className={heading}>{current?.label || stage} notes</h2>
          <span className="shrink-0 text-xs text-muted">
            {filled(review.sections, stage)} of {written(review.sections, stage)} written
          </span>
        </div>
        <p className="mt-1 text-xs text-muted">{canWrite ? "Saves as you type. One person types in a section at a time." : "Only leads and scribes write. This updates live."}</p>
      </div>
      {earlier.length > 0 && (
        <div className="space-y-2">
          {earlier.map((s) => (
            <Earlier key={s.key} season={season} stage={s} review={review} />
          ))}
        </div>
      )}
      <Notice tone="error">{error}</Notice>
      {sections.length ? (
        shown.map((section) => {
          if (section.invite) return <InviteSection key={section.key} code={code} section={section} invites={review.invites} canWrite={canWrite} onInvites={onInvites} />;
          if (section.retired) return <Retired key={section.key} section={section} />;
          if (!canWrite) return <ReadSection key={section.key} section={section} now={now} />;
          return <SummarySection key={section.key} code={code} section={section} now={now} onReview={onReview} blind={blind} />;
        })
      ) : (
        <p className="text-sm text-muted">No sections for this stage. Admins can add them in rush admin.</p>
      )}
      {blank.length > 0 && <p className="text-sm text-muted">Nothing yet for {blank.map((s) => s.label).join(", ")}.</p>}
      <Results season={season} results={results} />
    </section>
  );
}
