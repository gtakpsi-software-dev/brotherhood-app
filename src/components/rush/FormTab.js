"use client";

import { useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import { Label, Textarea } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import { card, linesToList, listToLines } from "./seasonText";

const LISTS = [
  { key: "majors", label: "Majors", hint: "Rushees can also pick Other and type one" },
  { key: "classYears", label: "Class years" },
  { key: "pronouns", label: "Pronouns", hint: "Optional for rushees" },
  { key: "exposure", label: "How they heard about us" },
];

export default function FormTab({ season, onSaved }) {
  const [lists, setLists] = useState(() => Object.fromEntries(LISTS.map(({ key }) => [key, listToLines(season.form[key])])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    const form = Object.fromEntries(LISTS.map(({ key }) => [key, linesToList(lists[key])]));
    try {
      const { data } = await rushAPI.updateSeason(season.id, { form });
      onSaved(data.data, "Saved the form options.");
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the form options."));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={`${card} space-y-6`}>
      <p className="text-sm text-muted">The choices rushees see on the registration form. One option per line, in the order shown.</p>
      <div className="grid gap-5 lg:grid-cols-2">
        {LISTS.map(({ key, label, hint }) => (
          <div key={key}>
            <Label htmlFor={`form-${key}`} hint={hint || `${linesToList(lists[key]).length} options`}>{label}</Label>
            <Textarea
              id={`form-${key}`}
              value={lists[key]}
              onChange={(e) => setLists((current) => ({ ...current, [key]: e.target.value }))}
              rows={key === "majors" || key === "exposure" ? 12 : 5}
              disabled={busy}
            />
          </div>
        ))}
      </div>
      <Notice tone="error">{error}</Notice>
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save form options"}</Button>
      </div>
    </form>
  );
}
