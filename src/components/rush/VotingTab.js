"use client";

import { useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import { Input, Label, Select } from "@/components/ui/Field";
import Fold from "./Fold";
import SaveBar from "./SaveBar";
import { card, sectionTitle } from "./seasonText";
import { thresholdText } from "./voteText";

const SWITCHES = [
  { key: "allowChangeWhileOpen", label: "Brothers can change their vote until it closes" },
  { key: "sealedResults", label: "Seal bid results until the reveal, even from the runner" },
  { key: "anonymousMid", label: "Brothers can tap Mid on their phones for an In cloud rushee. The runner sees how many, never who" },
];

const whole = (value) => (value === "" ? "" : Number(value));

const PRESETS = [
  { key: "1/2+", label: "More than half", num: 1, den: 2, strict: true },
  { key: "2/3", label: "At least 2/3", num: 2, den: 3, strict: false },
  { key: "2/3+", label: "More than 2/3", num: 2, den: 3, strict: true },
  { key: "3/4", label: "At least 3/4", num: 3, den: 4, strict: false },
];

const presetOf = ({ num, den, strict }) => PRESETS.find((p) => p.num === num && p.den === den && p.strict === Boolean(strict));

function ThresholdField({ id, label, value, onChange, disabled }) {
  const [custom, setCustom] = useState(() => !presetOf(value));
  const set = (changes) => onChange({ ...value, ...changes });
  const pick = (key) => {
    setCustom(key === "custom");
    const preset = PRESETS.find((p) => p.key === key);
    if (preset) onChange({ num: preset.num, den: preset.den, strict: preset.strict });
  };
  return (
    <div className="space-y-3">
      <div>
        <Label htmlFor={id}>{label}</Label>
        <Select id={id} value={custom ? "custom" : presetOf(value).key} onChange={(e) => pick(e.target.value)} disabled={disabled}>
          {PRESETS.map((p) => (
            <option key={p.key} value={p.key}>{p.label}</option>
          ))}
          <option value="custom">Something else</option>
        </Select>
      </div>
      {custom && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-20">
            <Label htmlFor={`${id}-num`}>Votes for</Label>
            <Input id={`${id}-num`} type="number" inputMode="numeric" min={1} max={99} required value={value.num} onChange={(e) => set({ num: whole(e.target.value) })} disabled={disabled} />
          </div>
          <div className="w-20">
            <Label htmlFor={`${id}-den`}>Out of</Label>
            <Input id={`${id}-den`} type="number" inputMode="numeric" min={1} max={100} required value={value.den} onChange={(e) => set({ den: whole(e.target.value) })} disabled={disabled} />
          </div>
          <label className="flex min-h-12 items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={value.strict} onChange={(e) => set({ strict: e.target.checked })} disabled={disabled} className="h-5 w-5 accent-navy" />
            A tie fails
          </label>
          {value.num && value.den ? <p className="w-full text-xs text-muted">Passes with {thresholdText(value)}.</p> : null}
        </div>
      )}
    </div>
  );
}

export default function VotingTab({ season, onSaved }) {
  const [voting, setVoting] = useState(season.voting);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (changes) => setVoting((current) => ({ ...current, ...changes }));
  const dirty = JSON.stringify(voting) !== JSON.stringify(season.voting);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await rushAPI.updateSeason(season.id, { voting });
      onSaved(data.data, "Saved the voting settings.");
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the voting settings."));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={`${card} space-y-8`}>
      <section className="space-y-4">
        <div>
          <h3 className={sectionTitle}>What it takes to pass</h3>
          <p className="mt-1 text-xs text-muted">Of the votes cast; abstains don&apos;t count. Changes apply to the next vote.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <ThresholdField id="bid" label="Extend a bid" value={voting.bidThreshold} onChange={(bidThreshold) => set({ bidThreshold })} disabled={busy} />
          <ThresholdField id="in-cloud" label="Place the In cloud in the pledge class" value={voting.inCloudThreshold} onChange={(inCloudThreshold) => set({ inCloudThreshold })} disabled={busy} />
        </div>
      </section>
      <Fold
        title="How voting works"
        summary={[
          `${voting.discussionMinutes}-minute discussions`,
          voting.sealedResults ? "results sealed until the reveal" : "results shown right away",
          voting.allowChangeWhileOpen ? "votes can be changed until close" : "votes are final",
        ].join(", ")}
        action="Change"
        disabled={busy}
      >
        <div className="w-40">
          <Label htmlFor="discussion-minutes" hint="0 to 30">Discussion minutes</Label>
          <Input id="discussion-minutes" type="number" inputMode="numeric" min={0} max={30} required value={voting.discussionMinutes} onChange={(e) => set({ discussionMinutes: whole(e.target.value) })} disabled={busy} />
        </div>
        <div>
          {SWITCHES.map(({ key, label }) => (
            <label key={key} className="flex min-h-11 items-center gap-3 py-1 text-sm text-ink">
              <input type="checkbox" checked={voting[key] ?? true} onChange={(e) => set({ [key]: e.target.checked })} disabled={busy} className="h-5 w-5 shrink-0 accent-navy" />
              {label}
            </label>
          ))}
        </div>
      </Fold>
      <SaveBar label="Save voting settings" busy={busy} dirty={dirty} error={error} />
    </form>
  );
}
