"use client";

import { useState } from "react";
import { pointsAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import { Input } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import Tag from "@/components/ui/Tag";
import { SOURCE_LABEL, eventDay, signed } from "./pointsText";

function VoidForm({ entry, onDone, onCancel }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await pointsAPI.voidEntry(entry.id, reason);
      onDone();
    } catch (err) {
      setError(errorMessage(err, "Couldn't void that entry."));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-2 space-y-2">
      <Notice tone="error">{error}</Notice>
      <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why void it?" aria-label="Reason for voiding" maxLength={300} autoFocus className="h-11!" />
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="danger" disabled={busy || !reason.trim()}>Void</Button>
        <Button size="sm" variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>
      </div>
    </form>
  );
}

export default function EntryList({ entries, canManage, onChanged, showMember = false, empty = "No adjustments." }) {
  const [voiding, setVoiding] = useState(null);

  if (!entries.length) return <p className="px-5 py-6 text-sm text-muted">{empty}</p>;

  return (
    <ul className="divide-y divide-line">
      {entries.map((e) => (
        <li key={e.id} className={`px-5 py-3 ${e.voided ? "bg-mist/60" : ""}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {showMember && <p className="text-sm font-semibold text-ink">{e.member}</p>}
              <p className={e.voided ? "text-muted line-through" : "text-ink"}>{e.reason}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                <span>{e.category}</span>
                <span>{eventDay(e.createdAt)}</span>
                {e.createdBy && <span>by {e.createdBy}</span>}
                {e.source !== "manual" && <Tag>{SOURCE_LABEL[e.source] || e.source}</Tag>}
              </p>
              {e.voided && (
                <p className="mt-1 text-xs text-danger">
                  Voided{e.voidedBy ? ` by ${e.voidedBy}` : ""}: {e.voidReason}
                </p>
              )}
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span className={`font-display tabular-nums ${e.voided ? "text-muted line-through" : e.points < 0 ? "text-danger" : "text-navy"}`}>{signed(e.points)}</span>
              {canManage && !e.voided && voiding !== e.id && (
                <button type="button" onClick={() => setVoiding(e.id)} className="min-h-9 px-1 text-xs text-muted underline hover:text-danger">
                  Void
                </button>
              )}
            </div>
          </div>
          {voiding === e.id && (
            <VoidForm
              entry={e}
              onCancel={() => setVoiding(null)}
              onDone={() => {
                setVoiding(null);
                onChanged();
              }}
            />
          )}
        </li>
      ))}
    </ul>
  );
}
