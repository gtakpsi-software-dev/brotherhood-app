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

function PublishActions({ season, onSaved }) {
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
            <Button key={key} variant={key === "close" ? "outline" : "primary"} onClick={() => setPending(key)}>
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
    <section className={`${card} space-y-5`}>
      <div>
        <h3 className={sectionTitle}>What rushees will see</h3>
        <p className="mt-1 text-xs text-muted">From the saved settings. PIS slots are listed on the PIS tab.</p>
      </div>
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
    </section>
  );
}

export default function PublishTab({ season, onSaved }) {
  const last = season.publishedAt ? `${formatWhen(season.publishedAt, season.timezone)} (version ${season.publishedVersion})` : "Never";

  return (
    <div className="space-y-6">
      <section className={`${card} space-y-4`}>
        <div className="flex flex-wrap items-center gap-3">
          <h3 className={sectionTitle}>Status</h3>
          <Tag tone={season.status === "live" ? "dark" : "light"}>{STATUS_LABEL[season.status]}</Tag>
        </div>
        <p className="text-sm text-ink-soft">Last published: {last}</p>
        {season.hasUnpublishedChanges && <Notice>You have saved changes rushees don&apos;t see yet. Republish to send them.</Notice>}
        <PublishActions key={`${season.status}-${season.publishedVersion}`} season={season} onSaved={onSaved} />
      </section>
      <Preview season={season} />
    </div>
  );
}
