"use client";

import { useEffect, useState } from "react";
import { ArrowUpIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";
import { card, linesToList, listToLines, sectionTitle } from "./seasonText";

const newId = (prefix) => `${prefix}${Math.random().toString(36).slice(2, 10)}`;

const toQuestion = (q) => ({ ...q, options: listToLines(q.options) });
const fromQuestion = (q) => ({ id: q.id, text: q.text.trim(), type: q.type, options: q.type === "mc" ? linesToList(q.options) : [] });

const toBucket = (b) => ({ id: b.id, name: b.name, lines: listToLines(b.questions.map((q) => q.text)), known: new Map(b.questions.map((q) => [q.text, q.id])) });
const fromBucket = (b) => ({
  id: b.id,
  name: b.name.trim(),
  questions: linesToList(b.lines).map((text) => ({ id: b.known.get(text) || newId("q"), text })),
});

const iconButton = "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-mist hover:text-ink disabled:opacity-40";

function QuestionList({ idPrefix, items, onChange, disabled, addLabel }) {
  const update = (id, changes) => onChange(items.map((q) => (q.id === id ? { ...q, ...changes } : q)));
  const move = (index) => onChange([...items.slice(0, index - 1), items[index], items[index - 1], ...items.slice(index + 1)]);
  return (
    <div className="space-y-3">
      {items.map((q, index) => (
        <div key={q.id} className="space-y-3 rounded-[22px] border border-line bg-mist/50 p-3.5">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <label htmlFor={`${idPrefix}-${q.id}`} className="sr-only">Question {index + 1}</label>
              <Input id={`${idPrefix}-${q.id}`} value={q.text} onChange={(e) => update(q.id, { text: e.target.value })} maxLength={500} placeholder="Question" disabled={disabled} required />
            </div>
            <button type="button" className={iconButton} onClick={() => move(index)} disabled={disabled || index === 0} aria-label="Move up">
              <ArrowUpIcon className="h-4 w-4" aria-hidden />
            </button>
            <button type="button" className={iconButton} onClick={() => onChange(items.filter((x) => x.id !== q.id))} disabled={disabled} aria-label="Remove question">
              <XMarkIcon className="h-5 w-5" aria-hidden />
            </button>
          </div>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Answer type">
            {[["long", "Written answer"], ["mc", "Multiple choice"]].map(([type, label]) => (
              <button
                key={type}
                type="button"
                role="radio"
                aria-checked={q.type === type}
                onClick={() => update(q.id, { type })}
                disabled={disabled}
                className={`min-h-9 rounded-full border px-3.5 text-xs ${q.type === type ? "border-navy bg-navy text-paper" : "border-line bg-paper text-ink-soft"}`}
              >
                {label}
              </button>
            ))}
          </div>
          {q.type === "mc" && (
            <div>
              <Label htmlFor={`${idPrefix}-${q.id}-options`} hint="One per line">Choices</Label>
              <Textarea id={`${idPrefix}-${q.id}-options`} rows={2} value={q.options} onChange={(e) => update(q.id, { options: e.target.value })} disabled={disabled} />
            </div>
          )}
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={() => onChange([...items, { id: newId("q"), text: "", type: "long", options: "" }])} disabled={disabled}>{addLabel}</Button>
    </div>
  );
}

function Buckets({ items, onChange, disabled }) {
  const update = (id, changes) => onChange(items.map((b) => (b.id === id ? { ...b, ...changes } : b)));
  return (
    <div className="space-y-3">
      {items.map((b) => {
        const count = linesToList(b.lines).length;
        return (
          <div key={b.id} className="space-y-3 rounded-[22px] border border-line bg-mist/50 p-3.5">
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Label htmlFor={`bucket-${b.id}`}>Bucket</Label>
                <Input id={`bucket-${b.id}`} value={b.name} onChange={(e) => update(b.id, { name: e.target.value })} maxLength={60} placeholder="Leadership" disabled={disabled} required />
              </div>
              <button type="button" className={`${iconButton} mb-1`} onClick={() => onChange(items.filter((x) => x.id !== b.id))} disabled={disabled} aria-label={`Remove ${b.name || "bucket"}`}>
                <XMarkIcon className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <div>
              <Label htmlFor={`bucket-${b.id}-questions`} hint={`${count} question${count === 1 ? "" : "s"} · one per line`}>Questions</Label>
              <Textarea id={`bucket-${b.id}-questions`} rows={4} value={b.lines} onChange={(e) => update(b.id, { lines: e.target.value })} disabled={disabled} />
            </div>
          </div>
        );
      })}
      <Button size="sm" variant="outline" onClick={() => onChange([...items, { id: newId("b"), name: "", lines: "", known: new Map() }])} disabled={disabled}>Add bucket</Button>
    </div>
  );
}

export default function PisQuestions({ season }) {
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    rushAPI
      .pisSettings(season.id)
      .then(({ data }) => {
        const q = data.data.questions;
        setForm({ fixed: q.fixed.map(toQuestion), buckets: q.buckets.map(toBucket), verdict: q.verdict.map(toQuestion) });
      })
      .catch((err) => setError(errorMessage(err, "Couldn't load the question bank.")));
  }, [season.id]);

  const set = (changes) => {
    setNotice("");
    setForm((current) => ({ ...current, ...changes }));
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const questions = { fixed: form.fixed.map(fromQuestion), buckets: form.buckets.map(fromBucket), verdict: form.verdict.map(fromQuestion) };
      const { data } = await rushAPI.savePisSettings(season.id, { questions });
      const q = data.data.questions;
      setForm({ fixed: q.fixed.map(toQuestion), buckets: q.buckets.map(toBucket), verdict: q.verdict.map(toQuestion) });
      setNotice("Saved the question bank.");
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the question bank."));
    } finally {
      setBusy(false);
    }
  };

  if (!form) return <div className={card}>{error ? <Notice tone="error">{error}</Notice> : <Spinner />}</div>;

  return (
    <form onSubmit={submit} className={`${card} space-y-8`}>
      <div>
        <h3 className={sectionTitle}>Question bank</h3>
        <p className="mt-1 text-xs text-muted">Only PIS managers see the bank. Interviewers get the fixed questions, then one question from each bucket {season.pis.revealLeadMinutes} minutes before the PIS.</p>
      </div>
      <section className="space-y-3">
        <div>
          <h4 className="text-sm font-semibold text-ink">Fixed questions</h4>
          <p className="text-xs text-muted">Every rushee gets these, in this order. Use multiple choice for checks like &ldquo;Are you available Thursdays at 7 PM?&rdquo;</p>
        </div>
        <QuestionList idPrefix="fixed" items={form.fixed} onChange={(fixed) => set({ fixed })} disabled={busy} addLabel="Add fixed question" />
      </section>
      <section className="space-y-3">
        <div>
          <h4 className="text-sm font-semibold text-ink">Buckets</h4>
          <p className="text-xs text-muted">One question is drawn at random from each bucket per rushee, and stays the same for that PIS.</p>
        </div>
        <Buckets items={form.buckets} onChange={(buckets) => set({ buckets })} disabled={busy} />
      </section>
      <section className="space-y-3">
        <div>
          <h4 className="text-sm font-semibold text-ink">Verdict</h4>
          <p className="text-xs text-muted">Each interviewer answers these on their own. Bid committee sees every answer.</p>
        </div>
        <QuestionList idPrefix="verdict" items={form.verdict} onChange={(verdict) => set({ verdict })} disabled={busy} addLabel="Add verdict question" />
      </section>
      <Notice tone="error">{error}</Notice>
      <Notice tone="success">{notice}</Notice>
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save question bank"}</Button>
      </div>
    </form>
  );
}
