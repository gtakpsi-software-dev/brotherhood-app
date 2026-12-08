"use client";

import { useEffect, useState } from "react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import { Label, Textarea } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import { reasonLabel } from "./bidcomText";
import RatingRow from "./RatingRow";
import { timeIn } from "./rushFormat";

const TEXT_MAX = 2000;
const DRAFT_PREFIX = "rushDraft:";

const draftKey = (seasonId, rusheeId, nightId) => `${DRAFT_PREFIX}${seasonId}:${rusheeId}:${nightId}`;

const readDraft = (key) => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const writeDraft = (key, form) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(form));
  } catch {}
};

const dropDraft = (key) => {
  try {
    window.localStorage.removeItem(key);
  } catch {}
};

const fromComment = (comment) => ({ text: comment?.text || "", ratings: comment?.ratings || {} });

const missing = (rubric, form) => rubric.categories.filter((c) => !(c.key in form.ratings) || form.ratings[c.key] === undefined).length;

const payload = (rubric, form) => ({
  text: form.text.trim(),
  ratings: Object.fromEntries(rubric.categories.map((c) => [c.key, form.ratings[c.key] ?? null])),
});

function SavedCard({ night, onEdit, notice }) {
  return (
    <div className="flex items-center gap-3 rounded-[24px] border border-success/25 bg-success/5 p-4">
      <CheckCircleIcon className="h-7 w-7 shrink-0 text-success" aria-hidden />
      <p className="min-w-0 flex-1 text-sm text-ink">
        {notice ? `Saved for ${night.name}.` : `Your ${night.name} comment is saved.`}
        <span className="block text-xs text-muted">You can edit it until comments close.</span>
      </p>
      <Button size="sm" variant="outline" onClick={onEdit}>Edit</Button>
    </div>
  );
}

export default function CommentForm({ season, night, rusheeId, firstName, existing, onSaved, onDeleted, flag = null }) {
  const { rubric } = season;
  const key = draftKey(season.id, rusheeId, night.id);
  const [draft] = useState(() => readDraft(key));
  const [editing, setEditing] = useState(!existing || Boolean(draft) || Boolean(flag));
  const [form, setForm] = useState(() => draft || fromComment(existing));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [justSaved, setJustSaved] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (editing && dirty) writeDraft(key, form);
  }, [editing, dirty, form, key]);

  const update = (changes) => {
    setDirty(true);
    setForm((current) => ({ ...current, ...changes }));
  };
  const rate = (category, value) => update({ ratings: { ...form.ratings, [category]: value } });

  const left = missing(rubric, form);
  const ready = left === 0 && form.text.trim().length > 0;

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const body = payload(rubric, form);
      const { data } = existing ? await rushAPI.updateComment(existing.id, body) : await rushAPI.comment(rusheeId, body);
      dropDraft(key);
      setDirty(false);
      setEditing(false);
      setJustSaved(true);
      onSaved(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't save. Your comment is kept on this phone; try again."));
    } finally {
      setBusy(false);
    }
  };

  const cancel = () => {
    dropDraft(key);
    setDirty(false);
    setForm(fromComment(existing));
    setEditing(false);
    setError("");
  };

  const remove = async () => {
    setBusy(true);
    setError("");
    try {
      await rushAPI.removeComment(existing.id);
      dropDraft(key);
      setConfirmDelete(false);
      setForm(fromComment(null));
      setDirty(false);
      setEditing(true);
      onDeleted(existing.id);
    } catch (err) {
      setError(errorMessage(err, "Couldn't delete the comment."));
    } finally {
      setBusy(false);
    }
  };

  if (!editing && existing) {
    return <SavedCard night={night} notice={justSaved} onEdit={() => { setJustSaved(false); setEditing(true); }} />;
  }

  return (
    <section className="rounded-[28px] border border-line bg-paper">
      <div className="space-y-5 p-4 sm:p-6">
        <div>
          <h2 className="font-display text-base uppercase tracking-[0.12em] text-navy">
            {flag ? `Revise your ${night.name} comment` : existing ? "Edit your comment" : `Comment on ${firstName}`}
          </h2>
          <p className="mt-1 text-xs text-muted">
            {flag ? "Saving sends it back to bid committee as revised." : `Counts for ${night.name} · open until ${timeIn(season, night.commentClosesAt)}`}
          </p>
        </div>
        {flag && (
          <Notice>
            <span className="font-semibold">Bid committee: {reasonLabel(flag.reason)}.</span>
            {flag.note && <span className="block">&ldquo;{flag.note}&rdquo;</span>}
          </Notice>
        )}
        {draft && dirty === false && editing && <Notice>Restored your unsaved comment from this phone.</Notice>}
        {rubric.categories.map((category) => (
          <RatingRow
            key={category.key}
            id={`rate-${night.id}-${category.key}`}
            category={category}
            rubric={rubric}
            value={form.ratings[category.key]}
            onChange={(value) => rate(category.key, value)}
            disabled={busy}
          />
        ))}
        <div>
          <Label htmlFor={`comment-text-${night.id}`} hint={`${form.text.length}/${TEXT_MAX}`}>What stood out</Label>
          <Textarea
            id={`comment-text-${night.id}`}
            rows={5}
            maxLength={TEXT_MAX}
            value={form.text}
            onChange={(e) => update({ text: e.target.value })}
            placeholder="Conversations, impressions, anything bid committee should know."
            disabled={busy}
          />
        </div>
        {existing && !flag && (
          <div className="border-t border-line pt-4">
            {confirmDelete ? (
              <div className="flex flex-wrap items-center gap-2">
                <p className="w-full text-sm text-ink-soft">Delete your {night.name} comment?</p>
                <Button size="sm" variant="outline" onClick={() => setConfirmDelete(false)} disabled={busy}>Keep</Button>
                <Button size="sm" variant="danger" onClick={remove} disabled={busy}>Delete</Button>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="hit text-sm text-danger underline underline-offset-4">
                Delete comment
              </button>
            )}
          </div>
        )}
      </div>
      <div className="sticky bottom-0 z-20 rounded-b-[28px] border-t border-line bg-paper/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:px-6">
        <Notice tone="error" className="mb-3">{error}</Notice>
        {!ready && (
          <p className="mb-2 text-xs text-muted">
            {left ? `Rate ${left} more ${left === 1 ? "category" : "categories"}${rubric.allowNotSeen ? " (or tap Not seen)" : ""}.` : "Write a comment to save."}
          </p>
        )}
        <div className="flex gap-3">
          {existing && !flag && (
            <Button variant="outline" className="min-h-12 flex-1" onClick={cancel} disabled={busy}>Cancel</Button>
          )}
          <Button className="min-h-12 flex-[2]" onClick={save} disabled={!ready || busy}>
            {busy ? "Saving..." : flag ? "Save revision" : existing ? "Save changes" : "Save comment"}
          </Button>
        </div>
      </div>
    </section>
  );
}
