"use client";

import { useState } from "react";
import { CheckIcon } from "@heroicons/react/24/outline";
import Button from "@/components/ui/Button";
import { Label, Textarea } from "@/components/ui/Field";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";
import { TAG_COLORS, columnLabel, displayName, facts } from "./bidcomText";
import { ago, recentlyMoved } from "./BoardCard";

const NOTES_MAX = 2000;

export default function CardSheet({ card, board, now, onClose, onChange }) {
  const [notes, setNotes] = useState(card.notes || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { canEdit, canWrite, columns, tags } = board;
  const named = displayName(card) !== card.code;

  const apply = async (changes) => {
    setBusy(true);
    setError("");
    const message = await onChange(card, changes);
    setBusy(false);
    if (message) setError(message);
    return !message;
  };

  const toggleTag = (key) => apply({ tags: card.tags.includes(key) ? card.tags.filter((t) => t !== key) : [...card.tags, key] });

  return (
    <Modal open onClose={onClose} title={named ? `${card.code} · ${displayName(card)}` : card.code}>
      <div className="space-y-5 p-5 sm:p-6">
        <div className="space-y-1 text-sm text-ink-soft">
          {facts(card) && <p>{facts(card)}</p>}
          <p>
            Column: <span className="font-semibold text-ink">{columnLabel(columns, card.column)}</span>
            {recentlyMoved(card, now) && ` · moved by ${card.movedBy.name} ${ago(card.movedAt, now)}`}
          </p>
        </div>
        {canEdit && (
          <section className="space-y-2">
            <h3 className="text-xs uppercase tracking-[0.12em] text-muted">Move to</h3>
            <div className="grid grid-cols-2 gap-2">
              {columns.map((c) => {
                const here = c.key === card.column;
                return (
                  <button
                    key={c.key}
                    type="button"
                    disabled={busy || here}
                    onClick={async () => (await apply({ column: c.key, beforeId: null })) && onClose()}
                    className={`flex min-h-12 items-center justify-between gap-2 rounded-2xl border px-3 text-left text-sm ${
                      here ? "border-navy bg-navy text-paper" : "border-line bg-paper text-ink-soft active:bg-mist"
                    }`}
                  >
                    <span className="truncate">{c.label}</span>
                    {here && <CheckIcon className="h-4 w-4 shrink-0" aria-hidden />}
                  </button>
                );
              })}
            </div>
          </section>
        )}
        {(tags.length > 0 && (canEdit || card.tags.length > 0)) && (
          <section className="space-y-2">
            <h3 className="text-xs uppercase tracking-[0.12em] text-muted">Tags</h3>
            <div className="flex flex-wrap gap-2">
              {tags
                .filter((t) => canEdit || card.tags.includes(t.key))
                .map((t) => {
                  const on = card.tags.includes(t.key);
                  return (
                    <button
                      key={t.key}
                      type="button"
                      disabled={busy || !canEdit}
                      aria-pressed={on}
                      onClick={() => toggleTag(t.key)}
                      className={`min-h-10 rounded-full px-3.5 text-sm transition ${on ? TAG_COLORS[t.color] || TAG_COLORS.gray : "border border-dashed border-line text-muted"}`}
                    >
                      {t.label}
                    </button>
                  );
                })}
            </div>
          </section>
        )}
        {!canWrite && card.notes && (
          <section className="space-y-2">
            <h3 className="text-xs uppercase tracking-[0.12em] text-muted">Bid committee notes</h3>
            <p className="whitespace-pre-line text-sm leading-relaxed text-ink-soft">{card.notes}</p>
          </section>
        )}
        {canWrite && (
          <section className="space-y-2">
            <Label htmlFor="card-notes" hint={`${notes.length}/${NOTES_MAX}`}>Bid committee notes</Label>
            <Textarea id="card-notes" rows={4} maxLength={NOTES_MAX} value={notes} onChange={(e) => setNotes(e.target.value)} disabled={busy} />
            <div className="flex justify-end">
              <Button size="sm" onClick={() => apply({ notes: notes.trim() })} disabled={busy || notes.trim() === (card.notes || "")}>
                {busy ? "Saving..." : "Save notes"}
              </Button>
            </div>
          </section>
        )}
        <Notice tone="error">{error}</Notice>
      </div>
    </Modal>
  );
}
