"use client";

import { ratingColor, ratingInk, ratingTint, scale } from "./ratingScale";

export default function RatingRow({ id, category, rubric, value, onChange, disabled }) {
  const labelId = `${id}-label`;
  const scores = scale(rubric);
  const notSeen = value === null;

  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <div className="flex min-h-9 items-center justify-between gap-3">
        <legend id={labelId} className="min-w-0 font-display text-sm uppercase tracking-[0.1em] text-ink">
          {category.label}
        </legend>
        {rubric.allowNotSeen && (
          <button
            type="button"
            aria-pressed={notSeen}
            onClick={() => onChange(notSeen ? undefined : null)}
            className={`hit shrink-0 rounded-full border px-3 py-1.5 text-xs transition-colors ${
              notSeen ? "border-navy bg-navy text-paper" : "border-line bg-paper text-ink-soft active:bg-mist"
            }`}
          >
            Not seen
          </button>
        )}
      </div>
      {category.help && <p className="-mt-1 text-xs text-muted">{category.help}</p>}
      <div role="radiogroup" aria-labelledby={labelId} className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${scores.length}, minmax(0, 1fr))` }}>
        {scores.map((score) => {
          const checked = value === score;
          return (
            <button
              key={score}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={`${category.label}: ${score}`}
              onClick={() => onChange(score)}
              style={{
                borderColor: ratingColor(rubric, score),
                background: checked ? ratingColor(rubric, score) : typeof value === "number" || notSeen ? "var(--color-paper)" : ratingTint(rubric, score),
                color: checked ? ratingInk(rubric, score) : "var(--color-ink)",
              }}
              className={`h-12 min-w-0 rounded-2xl border-2 font-display text-lg leading-none transition-transform active:scale-95 ${
                checked ? "shadow-md" : typeof value === "number" || notSeen ? "opacity-55" : ""
              }`}
            >
              {score}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
