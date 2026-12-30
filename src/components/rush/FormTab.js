"use client";

import { useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import { Label, Textarea } from "@/components/ui/Field";
import Fold from "./Fold";
import SaveBar from "./SaveBar";
import { card, linesToList, listToLines } from "./seasonText";

const LISTS = [
  { key: "majors", label: "Majors", hint: "Rushees can also type their own", rows: 10 },
  { key: "exposure", label: "How they heard about us", rows: 10 },
  { key: "classYears", label: "Class years", rows: 5 },
  { key: "pronouns", label: "Pronouns", hint: "Optional for rushees", rows: 5 },
];

const initial = (season) => Object.fromEntries(LISTS.map(({ key }) => [key, listToLines(season.form[key])]));

const toBody = (lists) => Object.fromEntries(LISTS.map(({ key }) => [key, linesToList(lists[key])]));

export default function FormTab({ season, onSaved }) {
  const [start, setStart] = useState(() => initial(season));
  const [lists, setLists] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const form = toBody(lists);
  const dirty = JSON.stringify(form) !== JSON.stringify(toBody(start));

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await rushAPI.updateSeason(season.id, { form });
      const next = initial(data.data);
      setStart(next);
      setLists(next);
      onSaved(data.data, "Saved the sign-up choices.");
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the sign-up choices."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={`${card} space-y-5`}>
      <Fold
        title="Sign-up choices"
        summary={`${form.majors.length} majors, ${form.exposure.length} ways they heard, ${form.classYears.length} class years, ${form.pronouns.length} pronouns`}
        help="What rushees pick from when they register. One per line, in this order."
        disabled={busy}
      >
        <div className="grid gap-5 lg:grid-cols-2">
          {LISTS.map(({ key, label, hint, rows }) => (
            <div key={key}>
              <Label htmlFor={`form-${key}`} hint={hint || `${form[key].length} choices`}>{label}</Label>
              <Textarea id={`form-${key}`} value={lists[key]} onChange={(e) => setLists((current) => ({ ...current, [key]: e.target.value }))} rows={rows} disabled={busy} />
            </div>
          ))}
        </div>
      </Fold>
      {(dirty || busy || error) && <SaveBar label="Save choices" busy={busy} dirty={dirty} error={error} />}
    </form>
  );
}
