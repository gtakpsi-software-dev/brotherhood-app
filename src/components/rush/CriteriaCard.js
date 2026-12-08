"use client";

import { useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";

const toDraft = (criteria) => criteria.map((c) => ({ ...c, text: c.points.join("\n") }));

function Editor({ seasonId, criteria, onSaved, onCancel }) {
  const [draft, setDraft] = useState(() => toDraft(criteria));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const update = (key, change) => setDraft((current) => current.map((c) => (c.key === key ? { ...c, ...change } : c)));

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = draft.map((c) => ({ key: c.key, label: c.label.trim(), points: c.text.split("\n").map((p) => p.trim()).filter(Boolean) }));
      const { data } = await rushAPI.saveBidcomCriteria(seasonId, body);
      onSaved(data.data.bidcomCriteria);
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the criteria."));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-4">
      {draft.map((c) => (
        <div key={c.key} className="space-y-2 rounded-[20px] border border-line bg-mist/50 p-3">
          <Label htmlFor={`criteria-${c.key}`}>Name</Label>
          <Input id={`criteria-${c.key}`} value={c.label} maxLength={40} onChange={(e) => update(c.key, { label: e.target.value })} required disabled={busy} />
          <Label htmlFor={`criteria-${c.key}-points`} hint="One per line">Points</Label>
          <Textarea id={`criteria-${c.key}-points`} rows={4} value={c.text} onChange={(e) => update(c.key, { text: e.target.value })} disabled={busy} />
        </div>
      ))}
      <Notice tone="error">{error}</Notice>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>
        <Button size="sm" type="submit" disabled={busy}>{busy ? "Saving..." : "Save criteria"}</Button>
      </div>
    </form>
  );
}

export default function CriteriaCard({ seasonId, criteria: initial, canEdit, className = "" }) {
  const [criteria, setCriteria] = useState(initial);
  const [editing, setEditing] = useState(false);

  return (
    <details className={`group rounded-[24px] border border-line bg-paper ${className}`}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="font-display text-sm uppercase tracking-[0.18em] text-ink">Cloud criteria</span>
        <span className="flex items-center gap-2 text-xs text-muted">
          Reference only
          <ChevronDownIcon className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
        </span>
      </summary>
      <div className="space-y-4 border-t border-line px-4 pb-4 pt-3">
        {editing ? (
          <Editor
            seasonId={seasonId}
            criteria={criteria}
            onSaved={(saved) => {
              setCriteria(saved);
              setEditing(false);
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              {criteria.map((c) => (
                <section key={c.key} className="rounded-[18px] bg-mist/60 p-3">
                  <h3 className="font-display text-xs uppercase tracking-[0.16em] text-navy">{c.label}</h3>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm leading-snug text-ink-soft">
                    {c.points.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted">Never applied automatically. The committee decides.</p>
              {canEdit && <Button size="sm" variant="outline" onClick={() => setEditing(true)}>Edit</Button>}
            </div>
          </>
        )}
      </div>
    </details>
  );
}
