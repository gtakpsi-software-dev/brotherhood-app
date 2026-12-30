"use client";

import { useEffect, useState } from "react";
import { rushAPI, usersAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import { PillSelect } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import LabelListEditor, { toItems, withKeys } from "./LabelListEditor";
import MemberPicker from "./MemberPicker";
import Fold from "./Fold";
import ReleaseRow from "./ReleaseRow";
import SaveBar from "./SaveBar";
import SortingTab from "./SortingTab";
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
    } finally {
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

const nightText = (name) => ({
  action: `Release ${name} comments to bid committee`,
  confirm: `Bid committee will see every ${name} comment with the author's name.`,
  confirmHide: `Bid committee will stop seeing ${name} comments. Flags already made stay.`,
  released: `Released ${name} comments to bid committee.`,
  hidden: `${name} comments are hidden from bid committee again.`,
});

function Releases({ season, onSaved }) {
  return (
    <section className={`${card} space-y-4`}>
      <div>
        <h3 className={sectionTitle}>Release comments to bid committee</h3>
        <p className="mt-1 text-xs text-muted">Bid committee sees a night&apos;s comments only after you release them. Admins always see everything.</p>
      </div>
      {season.nights.some((n) => n.kind !== "event") ? (
        <ul className="space-y-2.5">
          {season.nights.filter((n) => n.kind !== "event").map((night) => (
            <ReleaseRow
              key={`${night.id}-${night.releasedToBidcomAt}`}
              season={season}
              title={night.name}
              releasedAt={night.releasedToBidcomAt}
              text={nightText(night.name)}
              call={(on) => (on ? rushAPI.releaseNight(season.id, night.id) : rushAPI.unreleaseNight(season.id, night.id))}
              onSaved={onSaved}
            />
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

  const body = {
    blindFields: BLINDABLE.filter((f) => blind.has(f.key)).map((f) => f.key),
    bidcomSections: withKeys(sections, keyFor, (item) => ({ stage: item.stage, ...(item.invite && { invite: item.invite }) })),
  };
  const [saved] = useState(() => JSON.stringify(body));
  const hiding = BLINDABLE.filter((f) => blind.has(f.key)).map((f) => f.label.toLowerCase());

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await rushAPI.updateSeason(season.id, body);
      onSaved(data.data, "Saved the bid committee settings.");
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the bid committee settings."));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={`${card} space-y-8`}>
      <Fold
        title="Blind mode"
        summary={hiding.length ? `Hides ${hiding.join(", ")}. Comments are cleaned to match.` : "Off. Bid committee sees everything."}
        help="Hidden from bid committee and the sorting board, where rushees show as codes like R-07. Hiding names or pronouns also swaps them out of the comments bid committee reads."
        action="Change"
        disabled={busy}
      >
        <div className="flex flex-wrap gap-2">
          {BLINDABLE.map((field) => (
            <label key={field.key} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm ${blind.has(field.key) ? "border-navy bg-navy/5 text-navy" : "border-line text-ink-soft"}`}>
              <input type="checkbox" checked={blind.has(field.key)} onChange={() => toggle(field.key)} disabled={busy} className="h-4 w-4 accent-navy" />
              Hide {field.label.toLowerCase()}
            </label>
          ))}
        </div>
      </Fold>
      <Fold
        title="Note sections"
        summary={STAGES.map((s) => `${s.label}: ${sections.filter((i) => i.stage === s.key).length}`).join(" · ")}
        help="What the scribe fills in at each stage. An invite section shows the invite switch and its reason instead of a text box."
        disabled={busy}
      >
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
      </Fold>
      <SaveBar label="Save settings" busy={busy} dirty={JSON.stringify(body) !== saved} error={error} />
    </form>
  );
}

export default function BidcomTab({ season, permissions, onSaved }) {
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
      {permissions["rush.bidcom.manage"] && <Members key={`members-${season.bidCommittee.join()}`} season={season} onSaved={onSaved} />}
      {permissions["rush.release"] && <Releases season={season} onSaved={onSaved} />}
      {permissions["rush.manage"] && <Settings key={`settings-${JSON.stringify([season.blindFields, season.bidcomSections])}`} season={season} onSaved={onSaved} />}
      {permissions["rush.manage"] && <SortingTab key={`sorting-${JSON.stringify(season.sorting)}`} season={season} onSaved={onSaved} />}
    </div>
  );
}
