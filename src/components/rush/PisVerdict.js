"use client";

import { useEffect, useRef, useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import { Textarea } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import { ChoiceChips } from "./PisChoice";
import useAutoGrow from "./useAutoGrow";

const SAVE_DELAY_MS = 800;

function Notes({ id, value, onChange, onBlur }) {
  const grow = useAutoGrow(value);
  return <Textarea ref={grow} id={id} rows={3} maxLength={2000} value={value} onChange={onChange} onBlur={onBlur} />;
}

export default function PisVerdict({ interviewId, questions, initial, onDoc }) {
  const [answers, setAnswers] = useState(() => ({ ...initial }));
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const pending = useRef({ changes: {}, timer: null });

  useEffect(() => () => clearTimeout(pending.current.timer), []);

  const flush = async () => {
    const changes = pending.current.changes;
    pending.current.changes = {};
    if (!Object.keys(changes).length) return;
    setStatus("Saving...");
    try {
      const { data } = await rushAPI.pisSaveVerdict(interviewId, changes);
      onDoc(data.data);
      setStatus("Saved");
      setError("");
    } catch (err) {
      pending.current.changes = { ...changes, ...pending.current.changes };
      setStatus("");
      setError(errorMessage(err, "Couldn't save your verdict. Keep typing to retry."));
    }
  };

  const change = (id, value, now = false) => {
    setAnswers((current) => ({ ...current, [id]: value }));
    pending.current.changes[id] = value;
    clearTimeout(pending.current.timer);
    if (now) flush();
    else pending.current.timer = setTimeout(flush, SAVE_DELAY_MS);
  };

  return (
    <div className="space-y-4">
      {questions.map((q) => (
        <div key={q.id} className="space-y-2">
          <label htmlFor={`verdict-${q.id}`} className="block text-[0.95rem] font-semibold leading-snug text-ink">{q.text}</label>
          {q.type === "mc" ? (
            <ChoiceChips name={q.text} options={q.options} value={answers[q.id] || ""} onPick={(value) => change(q.id, value, true)} />
          ) : (
            <Notes id={`verdict-${q.id}`} value={answers[q.id] || ""} onChange={(e) => change(q.id, e.target.value)} onBlur={flush} />
          )}
        </div>
      ))}
      <div className="flex justify-end text-xs text-muted" aria-live="polite">{status}</div>
      <Notice tone="error">{error}</Notice>
    </div>
  );
}
