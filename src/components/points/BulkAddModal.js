"use client";

import { useMemo, useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { pointsAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import { Input, Label, Select, Textarea } from "@/components/ui/Field";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";
import { CategorySelect } from "./AddPointsModal";
import { formatPoints, newBatchId } from "./pointsText";

const sub = "text-xs font-semibold uppercase tracking-[0.18em] text-ink-soft";

function Fixer({ line, options, onPick }) {
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <span className="min-w-0 truncate text-sm text-ink">{line}</span>
      <Select aria-label={`Match for ${line}`} value="" onChange={(e) => e.target.value && onPick(e.target.value)} className="sm:w-60">
        <option value="">Pick a member…</option>
        {options.map((p) => (
          <option key={p.id} value={p.id}>{p.name}</option>
        ))}
      </Select>
    </li>
  );
}

export default function BulkAddModal({ semesterId, people, categories, onClose, onSaved }) {
  const [text, setText] = useState("");
  const [result, setResult] = useState(null);
  const [picked, setPicked] = useState([]);
  const [fixed, setFixed] = useState({});
  const [categoryId, setCategoryId] = useState("");
  const [points, setPoints] = useState("");
  const [reason, setReason] = useState("");
  const [batchId] = useState(newBatchId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const everyone = useMemo(() => people.map((p) => ({ id: p.id, name: `${p.firstName} ${p.lastName}` })).sort((a, b) => a.name.localeCompare(b.name)), [people]);
  const nameOf = useMemo(() => new Map(everyone.map((p) => [p.id, p.name])), [everyone]);

  const match = async () => {
    setBusy(true);
    setError("");
    try {
      const { data } = await pointsAPI.match(semesterId, text);
      setResult(data.data);
      setPicked(data.data.matched.map((m) => m.userId));
      setFixed({});
    } catch (err) {
      setError(errorMessage(err, "Couldn't match those names."));
    } finally {
      setBusy(false);
    }
  };

  const chosen = [...new Set([...picked, ...Object.values(fixed)])];
  const open = result ? [...result.ambiguous.map((a) => ({ line: a.line, options: a.candidates })), ...result.unmatched.map((line) => ({ line, options: everyone }))].filter((o) => !fixed[o.line]) : [];

  const apply = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await pointsAPI.add({ semesterId, batchId, kind: "bulk", userIds: chosen, categoryId: categoryId || null, points: Number(points), reason: reason.trim() });
      onSaved(`Added ${formatPoints(Number(points))} to ${chosen.length} ${chosen.length === 1 ? "member" : "members"}.`);
    } catch (err) {
      setError(errorMessage(err, "Couldn't add those points."));
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="Bulk add" size="wide">
      <div className="space-y-5 p-5 sm:p-6">
        <Notice tone="error">{error}</Notice>
        {!result ? (
          <>
            <div>
              <Label htmlFor="bulk-names" hint="One per line">Names or emails</Label>
              <Textarea id="bulk-names" value={text} onChange={(e) => setText(e.target.value)} rows={10} placeholder={"Paste a sign-in list\nFirst Last\nLast, First\nname@example.com"} disabled={busy} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
              <Button onClick={match} disabled={busy || !text.trim()}>{busy ? "Matching…" : "Match names"}</Button>
            </div>
          </>
        ) : (
          <form onSubmit={apply} className="space-y-5">
            <section>
              <p className={sub}>Matched · {chosen.length}</p>
              {chosen.length ? (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {chosen.map((id) => (
                    <li key={id} className="inline-flex items-center gap-1 rounded-full border border-line bg-mist py-1 pl-3 pr-1 text-sm text-ink">
                      {nameOf.get(id) || "Member"}
                      <button
                        type="button"
                        onClick={() => {
                          setPicked((p) => p.filter((v) => v !== id));
                          setFixed((f) => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== id)));
                        }}
                        className="flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-paper"
                        aria-label={`Remove ${nameOf.get(id) || "member"}`}
                      >
                        <XMarkIcon className="h-4 w-4" aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted">Nobody matched yet.</p>
              )}
            </section>
            {open.length > 0 && (
              <section>
                <p className={sub}>Needs a match · {open.length}</p>
                <p className="mt-1 text-xs text-muted">Pick the right member, or leave a line to skip it.</p>
                <ul className="mt-2 divide-y divide-line overflow-hidden rounded-2xl border border-line">
                  {open.map((o) => (
                    <Fixer key={o.line} line={o.line} options={o.options} onPick={(id) => setFixed((f) => ({ ...f, [o.line]: id }))} />
                  ))}
                </ul>
              </section>
            )}
            {result.duplicates.length > 0 && <p className="text-xs text-muted">Skipped {result.duplicates.length} repeated {result.duplicates.length === 1 ? "line" : "lines"}.</p>}
            <div className="grid gap-4 border-t border-line pt-5 sm:grid-cols-2">
              <CategorySelect id="bulk-category" categories={categories} value={categoryId} onChange={setCategoryId} disabled={busy} />
              <div>
                <Label htmlFor="bulk-points" hint="Each member">Points</Label>
                <Input id="bulk-points" type="number" inputMode="decimal" step="any" value={points} onChange={(e) => setPoints(e.target.value)} disabled={busy} />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="bulk-reason">Reason</Label>
                <Input id="bulk-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Shown to each member" disabled={busy} />
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="ghost" onClick={() => setResult(null)} disabled={busy}>Back</Button>
              <Button type="submit" disabled={busy || !chosen.length || !Number(points) || !reason.trim()}>
                {busy ? "Adding…" : `Add to ${chosen.length} ${chosen.length === 1 ? "member" : "members"}`}
              </Button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
