"use client";

import { useEffect, useState } from "react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { rushAPI } from "@/lib/api";
import { blindWords, quoted } from "@/lib/blindWords";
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

function PostedCard({ night }) {
  return (
    <div className="flex items-center gap-3 rounded-[24px] border border-success/25 bg-success/5 p-4">
      <CheckCircleIcon className="h-7 w-7 shrink-0 text-success" aria-hidden />
      <p className="min-w-0 flex-1 text-sm text-ink">
        Your {night.name} comment is posted.
        <span className="block text-xs text-muted">It can&apos;t be changed unless bid committee asks you to revise it.</span>
      </p>
    </div>
  );
}

export default function CommentForm({ season, night, rusheeId, firstName, lastName, existing, onSaved, flag = null }) {
  const { rubric } = season;
  const key = draftKey(season.id, rusheeId, night.id);
  const writing = !existing || Boolean(flag);
  const [draft] = useState(() => (writing ? readDraft(key) : null));
  const [form, setForm] = useState(() => draft || fromComment(existing));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (writing && dirty) writeDraft(key, form);
  }, [writing, dirty, form, key]);

  const update = (changes) => {
    setDirty(true);
    setForm((current) => ({ ...current, ...changes }));
  };
  const rate = (category, value) => update({ ratings: { ...form.ratings, [category]: value } });

  const swapped = season.swapped || [];
  const caught = blindWords(form.text, { names: swapped.includes("name") ? [firstName, lastName] : [], pronouns: swapped.includes("pronouns") });
  const left = missing(rubric, form);
  const ready = left === 0 && form.text.trim().length > 0;
  let hint = flag ? "You can't edit it again after this." : "You can't edit it after you post.";
  if (left) hint = `Rate ${left} more ${left === 1 ? "category" : "categories"}${rubric.allowNotSeen ? " (or tap Not seen)" : ""}.`;
  else if (!ready) hint = "Write a comment to post.";

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const body = payload(rubric, form);
      const { data } = existing ? await rushAPI.updateComment(existing.id, body) : await rushAPI.comment(rusheeId, body);
      dropDraft(key);
      setDirty(false);
      onSaved(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't save. Your comment is kept on this phone; try again."));
    } finally {
      setBusy(false);
    }
  };

  if (!writing) return <PostedCard night={night} />;

  return (
    <section className="rounded-[28px] border border-line bg-paper">
      <div className="space-y-5 p-4 sm:p-6">
        <div>
          <h2 className="font-display text-base uppercase tracking-[0.12em] text-navy">
            {flag ? `Revise your ${night.name} comment` : `Comment on ${firstName}`}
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
        {draft && !dirty && <Notice>Restored your unsaved comment from this phone.</Notice>}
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
          {caught.length > 0 && (
            <p className="mt-2 text-xs text-gold-deep" role="status">
              Bid committee reads this blind, so {quoted(caught)} will be swapped out. Try &ldquo;they&rdquo; so it reads the way you mean it.
            </p>
          )}
        </div>
      </div>
      <div className="sticky bottom-0 z-20 rounded-b-[28px] border-t border-line bg-paper/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:px-6">
        <Notice tone="error" className="mb-3">{error}</Notice>
        <p className="mb-2 text-xs text-muted">{hint}</p>
        <Button className="min-h-12 w-full" onClick={save} disabled={!ready || busy}>
          {busy ? "Saving..." : flag ? "Save revision" : "Post comment"}
        </Button>
      </div>
    </section>
  );
}
