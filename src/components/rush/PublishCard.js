"use client";

import { useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import { formatWhen } from "@/lib/zonedTime";
import Button from "@/components/ui/Button";
import Notice from "@/components/ui/Notice";
import Tag from "@/components/ui/Tag";
import { STATUS_LABEL, card, sectionTitle } from "./seasonText";

const ACTIONS = {
  publish: {
    label: "Publish",
    confirm: "Rushees will see this season and can register during its window.",
    run: (id) => rushAPI.publish(id),
    done: "Published. Rushees now see this season.",
  },
  republish: {
    label: "Republish",
    confirm: "Rushees will see your latest changes.",
    run: (id) => rushAPI.publish(id),
    done: "Republished with your latest changes.",
  },
  close: {
    label: "Close for rushees",
    confirm: "Rushees can still sign in and see their details, but can't register or change anything.",
    run: (id) => rushAPI.unpublish(id),
    done: "Closed. The rushee site is read-only now.",
  },
};

const missing = (season) => [
  ...(season.registrationOpensAt && season.registrationClosesAt ? [] : ["Set when registration opens and closes"]),
  ...season.nights.filter((n) => !n.startsAt || !n.endsAt).map((n) => `Set a time for ${n.name}`),
];

function PublishActions({ season, disabled, onSaved }) {
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const keys = season.status === "live" ? ["republish", "close"] : ["publish"];

  const confirm = async () => {
    const action = ACTIONS[pending];
    setBusy(true);
    setError("");
    try {
      const { data } = await action.run(season.id);
      onSaved(data.data, action.done);
    } catch (err) {
      setError(errorMessage(err, `Couldn't ${action.label.toLowerCase()}.`));
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <Notice tone="error">{error}</Notice>
      {pending ? (
        <div className="space-y-3 rounded-2xl border border-gold/40 bg-gold-soft/60 px-4 py-3">
          <p className="text-sm text-ink-soft">{ACTIONS[pending].confirm}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => setPending(null)} disabled={busy}>Cancel</Button>
            <Button size="sm" variant={pending === "close" ? "danger" : "primary"} onClick={confirm} disabled={busy}>
              {busy ? "Working..." : ACTIONS[pending].label}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {keys.map((key) => (
            <Button key={key} size="sm" variant={key === "publish" || (key === "republish" && season.hasUnpublishedChanges) ? "primary" : "outline"} onClick={() => setPending(key)} disabled={disabled}>
              {ACTIONS[key].label}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

function Preview({ season }) {
  const tz = season.timezone;
  const registration = season.registrationOpensAt && season.registrationClosesAt
    ? `${formatWhen(season.registrationOpensAt, tz)} to ${formatWhen(season.registrationClosesAt, tz)}`
    : "Not set";

  return (
    <div className="space-y-5 rounded-[24px] border border-line bg-mist/50 p-4 sm:p-5">
      <div>
        <p className="font-display text-lg uppercase tracking-[0.08em] text-navy">{season.name}</p>
        <p className="mt-1 text-sm text-ink-soft">Registration: {registration}</p>
      </div>
      <div>
        <p className="text-xs uppercase tracking-[0.12em] text-muted">Schedule</p>
        {season.nights.length === 0 ? (
          <p className="mt-1 text-sm text-muted">No nights.</p>
        ) : (
          <ul className="mt-2 space-y-3">
            {season.nights.map((n) => (
              <li key={n.id} className="text-sm">
                <p className="text-ink">
                  {n.name}
                  {n.kind === "closed" && <span className="text-muted"> · invite only, not on the public schedule</span>}
                  {n.kind === "event" && <span className="text-muted"> · pre-rush event</span>}
                </p>
                <p className="text-ink-soft">{n.startsAt ? formatWhen(n.startsAt, tz) : <span className="text-danger">No time set</span>}{n.location && ` · ${n.location}`}</p>
                {n.details && <p className="whitespace-pre-line text-muted">{n.details}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <p className="text-xs uppercase tracking-[0.12em] text-muted">PIS</p>
        {season.pis.intro && <p className="mt-1 whitespace-pre-line text-sm text-ink-soft">{season.pis.intro}</p>}
        <p className="mt-1 text-sm text-ink-soft">
          {season.pis.locationText || "No location yet"} · changes allowed until {season.pis.rescheduleCutoffHours} hours before · flex window ±{season.pis.flexWindowMinutes} min
        </p>
      </div>
      <div>
        <p className="text-xs uppercase tracking-[0.12em] text-muted">Form</p>
        <p className="mt-1 text-sm text-ink-soft">
          {season.form.majors.length} majors, {season.form.classYears.length} class years, {season.form.pronouns.length} pronoun options, {season.form.exposure.length} ways they heard
        </p>
      </div>
      {season.contactEmail && <p className="text-sm text-ink-soft">Questions: {season.contactEmail}</p>}
    </div>
  );
}

export default function PublishCard({ season, unsaved, onSaved }) {
  const [previewing, setPreviewing] = useState(false);
  const todo = missing(season);
  const live = season.status === "live";
  let line = `Rushees see this season.${season.publishedAt ? ` Last published ${formatWhen(season.publishedAt, season.timezone)}.` : ""}`;
  if (season.status === "draft") line = todo.length ? "Rushees can't see this yet. Before you publish:" : "Rushees can't see this yet. It's ready to publish.";
  if (season.status === "closed") line = "Closed. The rushee site is read-only.";

  return (
    <section className={`${card} space-y-4`}>
      <div className="flex flex-wrap items-center gap-3">
        <h3 className={sectionTitle}>{season.name}</h3>
        <Tag tone={live ? "dark" : "light"}>{STATUS_LABEL[season.status]}</Tag>
        <button type="button" onClick={() => setPreviewing((on) => !on)} aria-expanded={previewing} className="hit ml-auto text-sm text-ink-soft underline underline-offset-4">
          {previewing ? "Hide preview" : "Preview"}
        </button>
      </div>
      <p className="text-sm text-ink-soft">{line}</p>
      {todo.length > 0 && !live && (
        <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
          {todo.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
      {unsaved ? <Notice>Save your changes below first.</Notice> : season.hasUnpublishedChanges && <Notice>You have saved changes rushees don&apos;t see yet. Republish to send them.</Notice>}
      {previewing && <Preview season={season} />}
      <PublishActions season={season} disabled={unsaved || (!live && todo.length > 0)} onSaved={onSaved} />
    </section>
  );
}
