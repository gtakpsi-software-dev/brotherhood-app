"use client";

import { useRef, useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import { formatWhen, isoToWall, wallToIso, zoneName } from "@/lib/zonedTime";
import ChoiceGroup from "@/components/feedback/ChoiceGroup";
import Button from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Field";
import Fold from "./Fold";
import SaveBar from "./SaveBar";
import { card, keyFor, sectionTitle } from "./seasonText";

const HOUR_MS = 60 * 60 * 1000;
const COMMENT_GRACE_MS = 6 * HOUR_MS;

const VISIBILITY = [
  { value: "own", label: "Own only", help: "Brothers see only their own comments. Bid committee sees nights you release to them." },
  { value: "afterOwn", label: "After own", help: "Brothers see everyone's comments on a rushee once they've commented on that rushee." },
  { value: "all", label: "Everyone", help: "Every brother sees every comment." },
];

const initial = (season) => ({
  visibility: season.commentVisibility,
  min: season.rubric.min,
  max: season.rubric.max,
  allowNotSeen: season.rubric.allowNotSeen,
  categories: season.rubric.categories.map((c) => ({ ...c, saved: true, uid: c.key })),
  windows: Object.fromEntries(
    season.nights.map((n) => [n.id, { opens: isoToWall(n.commentOpensAt, season.timezone), closes: isoToWall(n.commentClosesAt, season.timezone) }])
  ),
});

const defaultWindow = (night, timezone) => ({
  opens: night.startsAt ? formatWhen(night.startsAt, timezone) : "",
  closes: night.endsAt ? formatWhen(new Date(new Date(night.endsAt).getTime() + COMMENT_GRACE_MS).toISOString(), timezone) : "",
});

const toBody = (season, form) => {
  const taken = new Set(form.categories.filter((c) => c.saved).map((c) => c.key));
  const categories = form.categories.map((c) => {
    if (c.saved) return { key: c.key, label: c.label.trim(), help: c.help.trim() };
    const key = keyFor(c.label, taken);
    taken.add(key);
    return { key, label: c.label.trim(), help: c.help.trim() };
  });
  return {
    commentVisibility: form.visibility,
    rubric: { min: Number(form.min), max: Number(form.max), allowNotSeen: form.allowNotSeen, categories },
    nights: season.nights.map((n) => ({
      id: n.id,
      name: n.name,
      startsAt: n.startsAt,
      endsAt: n.endsAt,
      location: n.location,
      details: n.details,
      commentOpensAt: wallToIso(form.windows[n.id]?.opens, season.timezone),
      commentClosesAt: wallToIso(form.windows[n.id]?.closes, season.timezone),
    })),
  };
};

function Categories({ categories, onChange, disabled }) {
  const next = useRef(0);
  const update = (uid, changes) => onChange(categories.map((c) => (c.uid === uid ? { ...c, ...changes } : c)));
  const add = () => {
    next.current += 1;
    onChange([...categories, { uid: `new-${next.current}`, key: "", label: "", help: "", saved: false }]);
  };

  return (
    <div className="space-y-3">
      <ul className="space-y-3">
        {categories.map((c, index) => (
          <li key={c.uid} className="space-y-3 rounded-[24px] border border-line bg-mist/50 p-4">
            <div className="flex items-end gap-3">
              <div className="min-w-0 flex-1">
                <Label htmlFor={`cat-${c.uid}`} hint={c.saved ? undefined : "New"}>Category {index + 1}</Label>
                <Input id={`cat-${c.uid}`} value={c.label} onChange={(e) => update(c.uid, { label: e.target.value })} maxLength={60} required disabled={disabled} />
              </div>
              <Button size="sm" variant="ghost" className="mb-1 text-danger hover:bg-danger/5" onClick={() => onChange(categories.filter((x) => x.uid !== c.uid))} disabled={disabled || categories.length === 1}>
                Remove
              </Button>
            </div>
            <div>
              <Label htmlFor={`cat-help-${c.uid}`} hint="Optional">What to look for</Label>
              <Input id={`cat-help-${c.uid}`} value={c.help} onChange={(e) => update(c.uid, { help: e.target.value })} maxLength={300} disabled={disabled} />
            </div>
          </li>
        ))}
      </ul>
      <Button size="sm" variant="outline" onClick={add} disabled={disabled || categories.length >= 8}>Add category</Button>
    </div>
  );
}

function Windows({ season, windows, onChange, disabled }) {
  const zone = zoneName(null, season.timezone);
  const nights = season.nights.filter((n) => n.kind !== "event");
  if (!nights.length) return <p className="text-sm text-muted">Add nights on the Season tab first.</p>;
  return (
    <ul className="space-y-3">
      {nights.map((night) => {
        const fallback = defaultWindow(night, season.timezone);
        const value = windows[night.id] || { opens: "", closes: "" };
        const set = (changes) => onChange({ ...windows, [night.id]: { ...value, ...changes } });
        return (
          <li key={night.id} className="space-y-3 rounded-[24px] border border-line bg-mist/50 p-4">
            <p className="font-display text-sm uppercase tracking-[0.1em] text-ink">{night.name}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor={`open-${night.id}`} hint={fallback.opens ? `Default ${fallback.opens}` : "Set the night first"}>Comments open ({zone})</Label>
                <Input id={`open-${night.id}`} type="datetime-local" value={value.opens} onChange={(e) => set({ opens: e.target.value })} disabled={disabled} />
              </div>
              <div>
                <Label htmlFor={`close-${night.id}`} hint={fallback.closes ? `Default ${fallback.closes}` : ""}>Comments close ({zone})</Label>
                <Input id={`close-${night.id}`} type="datetime-local" value={value.closes} onChange={(e) => set({ closes: e.target.value })} disabled={disabled} />
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export default function CommentsTab({ season, onSaved }) {
  const [start] = useState(() => initial(season));
  const [form, setForm] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (changes) => setForm((current) => ({ ...current, ...changes }));
  const dirty = JSON.stringify(toBody(season, form)) !== JSON.stringify(toBody(season, start));
  const visibilityHelp = VISIBILITY.find((v) => v.value === form.visibility)?.help;

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await rushAPI.updateSeason(season.id, toBody(season, form));
      onSaved(data.data, "Saved the comment settings.");
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the comment settings."));
      setBusy(false);
    }
  };

  const custom = season.nights.filter((n) => form.windows[n.id]?.opens || form.windows[n.id]?.closes).length;

  return (
    <form onSubmit={submit} className={`${card} space-y-8`}>
      <section className="space-y-3">
        <h3 className={sectionTitle}>Who sees comments</h3>
        <ChoiceGroup label="Who sees comments" options={VISIBILITY} value={form.visibility} onChange={(visibility) => set({ visibility })} />
        <p className="text-xs text-muted">{visibilityHelp}</p>
      </section>
      <Fold
        title="Ratings"
        summary={`${form.min} to ${form.max} on ${form.categories.map((c) => c.label || "a new category").join(", ")}`}
        help="Every comment rates each category. Renaming keeps old ratings; removing a category hides its old ratings from new forms."
        disabled={busy}
      >
        <div className="grid grid-cols-2 gap-4 sm:max-w-sm">
          <div>
            <Label htmlFor="rubric-min">Lowest</Label>
            <Input id="rubric-min" type="number" inputMode="numeric" min={0} max={5} value={form.min} onChange={(e) => set({ min: e.target.value })} required disabled={busy} />
          </div>
          <div>
            <Label htmlFor="rubric-max">Highest</Label>
            <Input id="rubric-max" type="number" inputMode="numeric" min={2} max={10} value={form.max} onChange={(e) => set({ max: e.target.value })} required disabled={busy} />
          </div>
        </div>
        <label className="flex min-h-11 items-center gap-3 text-sm text-ink">
          <input type="checkbox" checked={form.allowNotSeen} onChange={(e) => set({ allowNotSeen: e.target.checked })} disabled={busy} className="h-5 w-5 accent-navy" />
          Allow &ldquo;Not seen&rdquo; for categories a brother didn&apos;t observe
        </label>
        <Categories categories={form.categories} onChange={(categories) => set({ categories })} disabled={busy} />
      </Fold>
      <Fold
        title="When comments are open"
        summary={custom ? `Custom times for ${custom} ${custom === 1 ? "night" : "nights"}. The rest run from the night's start until 6 hours after it ends.` : "From each night's start until 6 hours after it ends."}
        help="Leave a night blank to use the default: from its start until 6 hours after it ends."
        action="Change"
        disabled={busy}
      >
        <Windows season={season} windows={form.windows} onChange={(windows) => set({ windows })} disabled={busy} />
      </Fold>
      <SaveBar label="Save comment settings" busy={busy} dirty={dirty} error={error} />
    </form>
  );
}
