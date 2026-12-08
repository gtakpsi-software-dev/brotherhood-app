"use client";

import { useState } from "react";
import { errorMessage } from "@/lib/feedbackFormat";
import Notice from "@/components/ui/Notice";

export function ChoiceChips({ name, options, value, onPick, disabled }) {
  return (
    <div role="radiogroup" aria-label={name} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const on = value === option;
        return (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onPick(on ? "" : option)}
            className={`min-h-11 rounded-full border px-4 text-sm transition-colors disabled:opacity-60 ${on ? "border-navy bg-navy text-paper" : "border-line bg-paper text-ink-soft active:bg-mist hover:border-navy"}`}
          >
            {option}
          </button>
        );
      })}
    </div>
  );
}

export default function PisChoice({ question, save, onDoc, pick }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const choose = async (value) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await save({ value, rev: question.rev });
      onDoc(data.data);
    } catch (err) {
      const doc = err.response?.data?.data;
      if (doc && pick(doc)) onDoc(doc);
      setError(errorMessage(err, "Couldn't save that choice."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[0.95rem] font-semibold leading-snug text-ink">{question.text}</p>
        {question.updatedBy && <span className="shrink-0 text-xs text-muted">{question.updatedBy.name}</span>}
      </div>
      <ChoiceChips name={question.text} options={question.options} value={question.value} onPick={choose} disabled={busy} />
      <Notice tone="error">{error}</Notice>
    </div>
  );
}
