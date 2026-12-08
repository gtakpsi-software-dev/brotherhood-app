"use client";

import { useEffect, useRef, useState } from "react";
import { MinusIcon, PlusIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import { inputClass } from "@/components/ui/Field";

const MAX = 500;
const clamp = (n) => Math.min(MAX, Math.max(0, n));
const shown = (value) => (value === null || value === undefined ? "" : String(value));
const step = "flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-navy text-navy transition-colors hover:bg-navy hover:text-paper disabled:pointer-events-none disabled:opacity-40";

export default function Headcount({ value, apply }) {
  const [draft, setDraft] = useState(shown(value));
  const [error, setError] = useState("");
  const editing = useRef(false);
  const pending = useRef(0);
  const chain = useRef(Promise.resolve());
  const latest = useRef(value);
  latest.current = value;

  useEffect(() => {
    if (!editing.current && !pending.current) setDraft(shown(value));
  }, [value]);

  const save = (next) => {
    setDraft(shown(next));
    setError("");
    pending.current += 1;
    chain.current = chain.current.then(async () => {
      try {
        const { data } = await rushAPI.voteHeadcount(next);
        apply(data.data);
      } catch (err) {
        setError(errorMessage(err, "Couldn't save the headcount."));
        if (pending.current === 1) setDraft(shown(latest.current));
      } finally {
        pending.current -= 1;
      }
    });
  };

  const current = () => {
    const typed = Number.parseInt(draft, 10);
    return Number.isNaN(typed) ? value ?? null : typed;
  };

  const commit = () => {
    editing.current = false;
    const text = draft.trim();
    const next = text === "" ? null : Number.parseInt(text, 10);
    if (next !== null && Number.isNaN(next)) return setDraft(shown(value));
    const saved = next === null ? null : clamp(next);
    if (saved === (value ?? null)) return setDraft(shown(saved));
    save(saved);
  };

  const nudge = (delta) => save(clamp((current() ?? 0) + delta));
  const count = current();

  return (
    <section className="rounded-[30px] border border-line bg-paper px-5 py-4">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <label htmlFor="vote-headcount" className="text-sm font-semibold text-ink">Brothers in the room</label>
          <p className="text-xs text-muted">{count === null ? "Set it to see who's left to vote." : "Adjust as people come and go."}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" className={step} aria-label="One fewer" disabled={!count} onClick={() => nudge(-1)}>
            <MinusIcon className="h-5 w-5" aria-hidden strokeWidth={2} />
          </button>
          <input
            id="vote-headcount"
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX}
            placeholder="–"
            value={draft}
            onFocus={() => (editing.current = true)}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className={`${inputClass} w-20 px-2 text-center text-lg tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
          />
          <button type="button" className={step} aria-label="One more" disabled={count !== null && count >= MAX} onClick={() => nudge(1)}>
            <PlusIcon className="h-5 w-5" aria-hidden strokeWidth={2} />
          </button>
        </div>
      </div>
      {(error || count !== null) && (
        <div className="mt-2 flex items-center justify-between gap-3 text-xs">
          <p className="text-danger">{error}</p>
          {count !== null && (
            <button type="button" className="text-muted underline-offset-2 hover:text-ink hover:underline" onClick={() => save(null)}>
              Clear
            </button>
          )}
        </div>
      )}
    </section>
  );
}
