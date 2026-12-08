"use client";

import { useEffect, useState } from "react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { rushAPI, usersAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import { formatWhen } from "@/lib/zonedTime";
import Button from "@/components/ui/Button";
import { PillSelect } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import LabelListEditor, { toItems, withKeys } from "./LabelListEditor";
import MemberPicker from "./MemberPicker";
import { card, keyFor, sectionTitle } from "./seasonText";

const BLINDABLE = [
  { key: "name", label: "Name" },
  { key: "photo", label: "Photo" },
  { key: "pronouns", label: "Pronouns" },
  { key: "major", label: "Major" },
  { key: "classYear", label: "Class year" },
];

function Members({ season, onSaved }) {
  const [people, setPeople] = useState(null);
  const [members, setMembers] = useState(season.bidCommittee);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    usersAPI
      .list()
      .then(({ data }) => setPeople(data.data.filter((p) => p.isActive && (p.role === "brother" || p.role === "admin"))))
      .catch((err) => setError(errorMessage(err, "Couldn't load brothers.")));
  }, []);

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const { data } = await rushAPI.updateBidCommittee(season.id, members);
      onSaved(data.data, "Saved the bid committee.");
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the bid committee."));
      setBusy(false);
    }
  };

  return (
    <section className={`${card} space-y-5`}>
      <div>
        <h3 className={sectionTitle}>Bid committee</h3>
        <p className="mt-1 text-xs text-muted">Members get the bid committee workspace and can edit the sorting board. The list starts empty each season.</p>
      </div>
      {people ? (
        <MemberPicker id="bidcom-members" label="Members" hint={`${members.length} picked`} people={people} value={members} onChange={setMembers} disabled={busy} />
      ) : (
        !error && <p className="text-sm text-muted">Loading brothers...</p>
      )}
      <Notice tone="error">{error}</Notice>
      <div className="flex justify-end">
        <Button onClick={save} disabled={busy || !people}>{busy ? "Saving..." : "Save bid committee"}</Button>
      </div>
    </section>
  );
}

function ReleaseRow({ season, night, onSaved }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const released = Boolean(night.releasedToBidcomAt);

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      const { data } = released ? await rushAPI.unreleaseNight(season.id, night.id) : await rushAPI.releaseNight(season.id, night.id);
      onSaved(data.data, released ? `${night.name} comments are hidden from bid committee again.` : `Released ${night.name} comments to bid committee.`);
    } catch (err) {
      setError(errorMessage(err, "Couldn't change the release."));
      setBusy(false);
    }
  };

  return (
    <li className="space-y-3 rounded-[22px] border border-line bg-mist/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-sm uppercase tracking-[0.1em] text-ink">{night.name}</p>
          {released ? (
            <p className="mt-0.5 flex items-center gap-1 text-sm text-success">
              <CheckCircleIcon className="h-4 w-4" aria-hidden />
              Released {formatWhen(night.releasedToBidcomAt, season.timezone)}
            </p>
          ) : (
            <p className="mt-0.5 text-sm text-muted">Not released</p>
          )}
        </div>
        {!confirming && (
          <Button size="sm" variant={released ? "ghost" : "outline"} onClick={() => setConfirming(true)}>
            {released ? "Unrelease" : `Release ${night.name} comments to bid committee`}
          </Button>
        )}
      </div>
      {confirming && (
        <div className="space-y-2 rounded-2xl border border-gold/40 bg-paper p-3">
          <p className="text-sm text-ink-soft">
            {released
              ? `Bid committee will stop seeing ${night.name} comments. Flags already made stay.`
              : `Bid committee will see every ${night.name} comment with the author's name.`}
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setConfirming(false)} disabled={busy}>Cancel</Button>
            <Button size="sm" variant={released ? "danger" : "primary"} onClick={run} disabled={busy}>
              {busy ? "Saving..." : released ? "Unrelease" : "Release"}
            </Button>
          </div>
        </div>
      )}
      <Notice tone="error">{error}</Notice>
    </li>
  );
}

function Releases({ season, onSaved }) {
  return (
    <section className={`${card} space-y-4`}>
      <div>
        <h3 className={sectionTitle}>Release comments</h3>
        <p className="mt-1 text-xs text-muted">Bid committee sees a night&apos;s comments only after you release them. Admins always see everything.</p>
      </div>
      {season.nights.some((n) => n.kind !== "event") ? (
        <ul className="space-y-2.5">
          {season.nights.filter((n) => n.kind !== "event").map((night) => (
            <ReleaseRow key={`${night.id}-${night.releasedToBidcomAt}`} season={season} night={night} onSaved={onSaved} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Add nights on the Season tab first.</p>
      )}
    </section>
  );
}

const STAGES = [
  { key: "open", label: "Open nights" },
  { key: "pis", label: "PIS" },
  { key: "closed", label: "Closed night" },
];

const SECTION_KINDS = [
  { key: "", label: "Notes" },
  { key: "pis", label: "PIS invite" },
  { key: "closedNight", label: "Closed night invite" },
];

function SectionKind({ item, items, onChange, disabled }) {
  const used = new Set(items.filter((i) => i.uid !== item.uid && i.invite).map((i) => i.invite));
  return (
    <div className="pb-0.5">
      <label htmlFor={`kind-${item.uid}`} className="sr-only">Kind</label>
      <PillSelect id={`kind-${item.uid}`} value={item.invite || ""} onChange={(e) => onChange({ invite: e.target.value || undefined })} disabled={disabled}>
        {SECTION_KINDS.map((k) => (
          <option key={k.key} value={k.key} disabled={Boolean(k.key) && used.has(k.key)}>{k.label}</option>
        ))}
      </PillSelect>
    </div>
  );
}

function Settings({ season, onSaved }) {
  const [blind, setBlind] = useState(() => new Set(season.blindFields));
  const [sections, setSections] = useState(() => toItems(season.bidcomSections));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const toggle = (key) =>
    setBlind((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = {
        blindFields: BLINDABLE.filter((f) => blind.has(f.key)).map((f) => f.key),
        bidcomSections: withKeys(sections, keyFor, (item) => ({ stage: item.stage, ...(item.invite && { invite: item.invite }) })),
      };
      const { data } = await rushAPI.updateSeason(season.id, body);
      onSaved(data.data, "Saved the bid committee settings.");
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the bid committee settings."));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={`${card} space-y-8`}>
      <section className="space-y-3">
        <div>
          <h3 className={sectionTitle}>Blind mode</h3>
          <p className="mt-1 text-xs text-muted">Hidden from bid committee and the sorting board. Rushees show as codes like R-07. Admins can show names for themselves.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {BLINDABLE.map((field) => (
            <label key={field.key} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm ${blind.has(field.key) ? "border-navy bg-navy/5 text-navy" : "border-line text-ink-soft"}`}>
              <input type="checkbox" checked={blind.has(field.key)} onChange={() => toggle(field.key)} disabled={busy} className="h-4 w-4 accent-navy" />
              Hide {field.label.toLowerCase()}
            </label>
          ))}
        </div>
      </section>
      <section className="space-y-3">
        <div>
          <h3 className={sectionTitle}>Summary sections</h3>
          <p className="mt-1 text-xs text-muted">The scribing template for each stage. An invite section shows the invite switch and its reason instead of a text box.</p>
        </div>
        {STAGES.map((stage) => {
          const mine = sections.filter((i) => i.stage === stage.key);
          return (
            <div key={stage.key} className="space-y-2">
              <p className="font-display text-xs uppercase tracking-[0.16em] text-navy">{stage.label}</p>
              <LabelListEditor
                idPrefix={`section-${stage.key}`}
                noun="Section"
                items={mine}
                onChange={(next) => setSections((current) => STAGES.flatMap((s) => (s.key === stage.key ? next : current.filter((i) => i.stage === s.key))))}
                min={0}
                max={15}
                fresh={{ stage: stage.key }}
                disabled={busy}
                extra={(item, change) => <SectionKind item={item} items={sections} onChange={change} disabled={busy} />}
              />
            </div>
          );
        })}
      </section>
      <Notice tone="error">{error}</Notice>
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save settings"}</Button>
      </div>
    </form>
  );
}

export default function BidcomTab({ season, permissions, onSaved }) {
  const version = `${season.id}-${season.updatedAt}`;
  return (
    <div className="space-y-6">
      {season.status === "live" && (permissions["rush.bidcom.manage"] || permissions["rush.bidcom"]) && (
        <section className={`${card} flex flex-wrap items-center justify-between gap-3`}>
          <div>
            <h3 className={sectionTitle}>Meeting rooms</h3>
            <p className="mt-1 text-xs text-muted">Set Bid Comm 1 and 2, their leads and standby members for each meeting night.</p>
          </div>
          <Button href="/rush/bidcom/rooms" size="sm" variant="outline">Set up rooms</Button>
        </section>
      )}
      {permissions["rush.bidcom.manage"] && <Members key={`members-${version}`} season={season} onSaved={onSaved} />}
      {permissions["rush.release"] && <Releases season={season} onSaved={onSaved} />}
      <Settings key={`settings-${version}`} season={season} onSaved={onSaved} />
    </div>
  );
}
