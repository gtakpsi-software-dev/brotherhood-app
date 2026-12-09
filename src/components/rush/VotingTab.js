"use client";

import { useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import { card, sectionTitle } from "./seasonText";
import { thresholdText } from "./voteText";

const whole = (value) => (value === "" ? "" : Number(value));

function ThresholdField({ id, label, value, onChange, disabled }) {
  const set = (changes) => onChange({ ...value, ...changes });
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-ink">{label}</legend>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-24">
          <Label htmlFor={`${id}-num`}>Votes for</Label>
          <Input id={`${id}-num`} type="number" inputMode="numeric" min={1} max={99} required value={value.num} onChange={(e) => set({ num: whole(e.target.value) })} disabled={disabled} />
        </div>
        <span className="pb-3 text-lg text-muted">/</span>
        <div className="w-24">
          <Label htmlFor={`${id}-den`}>Out of</Label>
          <Input id={`${id}-den`} type="number" inputMode="numeric" min={1} max={100} required value={value.den} onChange={(e) => set({ den: whole(e.target.value) })} disabled={disabled} />
        </div>
        <label className="flex min-h-12 items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={value.strict} onChange={(e) => set({ strict: e.target.checked })} disabled={disabled} className="h-5 w-5 accent-navy" />
          Must be more than this (a tie fails)
        </label>
      </div>
      {value.num && value.den ? <p className="text-xs text-muted">Passes with {thresholdText(value)}. Abstains don&apos;t count.</p> : null}
    </fieldset>
  );
}

export default function VotingTab({ season, onSaved }) {
  const [voting, setVoting] = useState(season.voting);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (changes) => setVoting((current) => ({ ...current, ...changes }));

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
          <h3 className={sectionTitle}>Pass thresholds</h3>
          <p className="mt-1 text-xs text-muted">Each motion keeps the threshold it started with, so changes apply to the next vote.</p>
        </div>
        <Notice>The bid threshold isn&apos;t confirmed yet. 2/3 is a placeholder: set the chapter&apos;s real rule before the bid vote.</Notice>
        <ThresholdField id="bid" label="Extend a bid (Mid and Out cloud)" value={voting.bidThreshold} onChange={(bidThreshold) => set({ bidThreshold })} disabled={busy} />
        <ThresholdField id="in-cloud" label="Place the In cloud in the pledge class" value={voting.inCloudThreshold} onChange={(inCloudThreshold) => set({ inCloudThreshold })} disabled={busy} />
      </section>
      <section className="space-y-3">
        <h3 className={sectionTitle}>Discussion</h3>
        <div className="w-40">
          <Label htmlFor="discussion-minutes" hint="0 to 30">Minutes</Label>
          <Input id="discussion-minutes" type="number" inputMode="numeric" min={0} max={30} required value={voting.discussionMinutes} onChange={(e) => set({ discussionMinutes: whole(e.target.value) })} disabled={busy} />
        </div>
        <p className="text-xs text-muted">Where the runner&apos;s discussion timer starts. Only the runner and the projector show it, and nothing happens at 0:00: the vote opens when the runner opens it.</p>
      </section>
      <section className="space-y-2">
        <h3 className={sectionTitle}>Ballots</h3>
        <label className="flex min-h-11 items-center gap-3 text-sm text-ink">
          <input type="checkbox" checked={voting.allowChangeWhileOpen} onChange={(e) => set({ allowChangeWhileOpen: e.target.checked })} disabled={busy} className="h-5 w-5 accent-navy" />
          Brothers can change their vote until it closes
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm text-ink">
          <input type="checkbox" checked={voting.sealedResults} onChange={(e) => set({ sealedResults: e.target.checked })} disabled={busy} className="h-5 w-5 accent-navy" />
          Seal bid results until the reveal (nobody, including the runner, sees them during the meeting)
        </label>
        <label className="flex min-h-11 items-center gap-3 text-sm text-ink">
          <input type="checkbox" checked={voting.anonymousMid ?? true} onChange={(e) => set({ anonymousMid: e.target.checked })} disabled={busy} className="h-5 w-5 accent-navy" />
          Brothers can tap Mid on their phones while an In cloud rushee is on the floor (the runner sees how many, never who)
        </label>
      </section>
      <Notice tone="error">{error}</Notice>
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save voting settings"}</Button>
      </div>
    </form>
  );
}
