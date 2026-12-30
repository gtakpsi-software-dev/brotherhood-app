"use client";

import { useCallback, useEffect, useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import { zoneName } from "@/lib/zonedTime";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";
import PisBoard from "./PisBoard";
import PisQuestions from "./PisQuestions";
import PisSettings from "./PisSettings";
import SlotGenerator from "./SlotGenerator";
import SlotList from "./SlotList";

const byStart = (a, b) => new Date(a.startsAt) - new Date(b.startsAt);

const VIEWS = [
  { key: "schedule", label: "Schedule" },
  { key: "questions", label: "Questions" },
  { key: "setup", label: "Slots & settings" },
];

function Slots({ season }) {
  const [slots, setSlots] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await rushAPI.slots(season.id);
      setSlots(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't load the PIS slots."));
    }
  }, [season.id]);

  useEffect(() => {
    load();
  }, [load]);

  const generated = (next, message) => {
    setSlots(next);
    setNotice(message);
  };
  const changed = (slot) => setSlots((current) => current.map((s) => (s.id === slot.id ? slot : s)).sort(byStart));
  const removed = (id) => setSlots((current) => current.filter((s) => s.id !== id));

  return (
    <>
      {slots && <SlotGenerator season={season} zone={zoneName(null, season.timezone)} count={slots.length} onGenerated={generated} />}
      <Notice tone="success">{notice}</Notice>
      <Notice tone="error">{error}</Notice>
      {slots ? <SlotList slots={slots} timezone={season.timezone} onChanged={changed} onRemoved={removed} /> : !error && <Spinner />}
    </>
  );
}

export default function PisTab({ season, onSaved }) {
  const live = season.status === "live";
  const [view, setView] = useState(live ? "schedule" : "setup");

  return (
    <div className="space-y-6">
      <div role="tablist" aria-label="PIS" className="no-scrollbar flex gap-1.5 overflow-x-auto">
        {VIEWS.map((v) => (
          <button
            key={v.key}
            type="button"
            role="tab"
            aria-selected={view === v.key}
            onClick={() => setView(v.key)}
            className={`min-h-10 shrink-0 rounded-full border px-4 text-sm ${view === v.key ? "border-navy bg-navy text-paper" : "border-line bg-paper text-ink-soft"}`}
          >
            {v.label}
          </button>
        ))}
      </div>
      {view === "schedule" && (live ? <PisBoard season={season} /> : <Notice>The schedule board opens once this season is published and live.</Notice>)}
      {view === "questions" && <PisQuestions season={season} />}
      {view === "setup" && (
        <>
          <PisSettings key={`${season.id}-${season.updatedAt}`} season={season} onSaved={onSaved} />
          <Slots season={season} />
        </>
      )}
    </div>
  );
}
