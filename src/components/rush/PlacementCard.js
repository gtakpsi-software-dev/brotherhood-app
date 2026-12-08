"use client";

import { useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import { PillSelect } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import { columnLabel } from "./bidcomText";
import { whenIn } from "./rushFormat";

const leader = (columns, tally) =>
  columns.reduce((best, c) => ((tally[c.key] || 0) > (tally[best] || 0) ? c.key : best), columns[0]?.key);

export default function PlacementCard({ season, code, columns, placement, canConfirm, onReview }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState("");
  const [confirming, setConfirming] = useState(false);
  const target = picked || leader(columns, placement.tally);
  const total = placement.votes.length;

  const run = async (call, fallback) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await call();
      onReview(data.data);
      return true;
    } catch (err) {
      setError(errorMessage(err, fallback));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const vote = (column) => run(() => rushAPI.votePlacement(code, placement.mine === column ? null : column), "Couldn't save your vote.");
  const confirm = async () => {
    if (await run(() => rushAPI.confirmPlacement(code, target), "Couldn't confirm the placement.")) setConfirming(false);
  };

  return (
    <section className="space-y-4 rounded-[28px] border border-line bg-paper p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-sm uppercase tracking-[0.18em] text-ink">Placement</h2>
        <span className="text-xs text-muted">{total} {total === 1 ? "vote" : "votes"}</span>
      </div>
      {placement.placedColumn && (
        <p className="rounded-2xl border border-success/25 bg-success/10 px-3.5 py-2.5 text-sm text-success">
          Placed in {columnLabel(columns, placement.placedColumn)}
          {placement.placedBy && ` by ${placement.placedBy.name}`}
          {placement.placedAt && ` · ${whenIn(season, placement.placedAt)}`}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {columns.map((c) => {
          const mine = placement.mine === c.key;
          const count = placement.tally[c.key] || 0;
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => vote(c.key)}
              disabled={busy}
              aria-pressed={mine}
              className={`flex min-h-12 items-center justify-between gap-2 rounded-2xl border px-3 text-left text-sm transition-colors ${
                mine ? "border-navy bg-navy text-paper" : "border-line bg-paper text-ink-soft hover:border-navy"
              }`}
            >
              <span className="min-w-0 truncate">{c.label}</span>
              <span className={`shrink-0 font-semibold ${mine ? "text-gold-light" : count ? "text-ink" : "text-muted"}`}>{count}</span>
            </button>
          );
        })}
      </div>
      {total > 0 && (
        <ul className="flex flex-wrap gap-1.5 text-xs">
          {placement.votes.map((v) => (
            <li key={v.id} className="rounded-full border border-line bg-mist px-2.5 py-1 text-ink-soft">
              {v.mine ? "You" : v.name} · {columnLabel(columns, v.column)}
            </li>
          ))}
        </ul>
      )}
      <Notice tone="error">{error}</Notice>
      {canConfirm && (
        <div className="space-y-2 border-t border-line pt-4">
          <p className="text-xs uppercase tracking-[0.12em] text-muted">Chair</p>
          {confirming ? (
            <div className="space-y-2">
              <p className="text-sm text-ink-soft">Move {code} to {columnLabel(columns, target)} on the sorting board?</p>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setConfirming(false)} disabled={busy}>Cancel</Button>
                <Button size="sm" onClick={confirm} disabled={busy}>{busy ? "Moving..." : "Confirm"}</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="placement-target" className="sr-only">Column</label>
              <PillSelect id="placement-target" value={target} onChange={(e) => setPicked(e.target.value)} className="min-w-0">
                {columns.map((c) => (
                  <option key={c.key} value={c.key}>{c.label} ({placement.tally[c.key] || 0})</option>
                ))}
              </PillSelect>
              <Button size="sm" onClick={() => setConfirming(true)} disabled={busy}>Confirm placement</Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
