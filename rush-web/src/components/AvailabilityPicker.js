"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { dayKey, dayLabel, fullDateTime, timeRange, zoneLabel } from "@/lib/time";
import Button from "./ui/Button";
import ErrorState from "./ui/ErrorState";
import Notice from "./ui/Notice";
import Spinner from "./ui/Spinner";

function groupByDay(slots, tz) {
  const days = new Map();
  for (const slot of [...slots].sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))) {
    const key = dayKey(slot.startsAt, tz);
    if (!days.has(key)) days.set(key, { key, label: dayLabel(slot.startsAt, tz), slots: [] });
    days.get(key).slots.push(slot);
  }
  return [...days.values()];
}

const countLabel = (count) => (count === 1 ? "1 time selected" : `${count} times selected`);

export function PisIntro({ season }) {
  const pis = season?.pis || {};
  const closesAt = pis.availabilityClosesAt && new Date(pis.availabilityClosesAt) > new Date() ? pis.availabilityClosesAt : null;
  return (
    <div className="space-y-3 leading-relaxed text-ink-soft">
      <p>The PIS is an interview to get to know a little more about you outside of a rush setting.</p>
      {pis.intro && <p className="whitespace-pre-line">{pis.intro}</p>}
      {pis.locationText && (
        <p>
          <span className="font-semibold text-ink">Where: </span>
          {pis.locationText}
        </p>
      )}
      <p className="text-sm">
        The more times you pick, the easier it is to fit you in. We&apos;ll post your interview time on your rush page.
        {closesAt && ` You can change your picks until ${fullDateTime(closesAt, season?.timezone)}.`}
      </p>
    </div>
  );
}

function CheckIcon() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0">
      <path d="M4.5 10.5l3.5 3.5 7.5-8" />
    </svg>
  );
}

function SlotGroup({ day, tz, selected, now, onToggle }) {
  return (
    <fieldset>
      <legend className="mb-3 font-display text-sm uppercase tracking-[0.14em] text-navy">{day.label}</legend>
      <div className="grid grid-cols-2 gap-3">
        {day.slots.map((slot) => {
          const checked = selected.has(slot.id);
          const passed = new Date(slot.startsAt).getTime() <= now;
          const disabled = passed || !slot.available;
          return (
            <button
              key={slot.id}
              type="button"
              aria-pressed={checked}
              disabled={disabled}
              onClick={() => onToggle(slot.id)}
              className={`flex min-h-14 flex-col items-center justify-center rounded-2xl border px-2 py-2 text-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-bright ${
                checked
                  ? "border-navy bg-navy text-paper"
                  : disabled
                    ? "cursor-not-allowed border-line bg-mist text-muted"
                    : "border-line bg-paper text-ink hover:border-navy"
              }`}
            >
              <span className="flex items-center gap-1.5 text-[15px] font-medium">
                {checked && <CheckIcon />}
                {timeRange(slot.startsAt, slot.endsAt, tz)}
              </span>
              {disabled && <span className="text-xs uppercase tracking-[0.12em]">{passed ? "Passed" : "Too soon"}</span>}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export default function AvailabilityPicker({ season, registration, onSaved, submitLabel = "Save availability", requireOne = false, onCancel }) {
  const tz = season?.timezone;
  const flexMinutes = season?.pis?.flexWindowMinutes || 30;
  const saved = registration?.pis;
  const [slots, setSlots] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [selected, setSelected] = useState(() => new Set((saved?.availability || []).map(String)));
  const [flex, setFlex] = useState(Boolean(saved?.flexWindow));
  const [showFallback, setShowFallback] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [now] = useState(() => Date.now());

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const { slots: list } = await api.slots();
      const next = (list || []).map((slot) => ({ ...slot, id: String(slot.id) }));
      const usable = new Set(next.filter((slot) => slot.available && new Date(slot.startsAt).getTime() > Date.now()).map((slot) => slot.id));
      setSlots(next);
      setSelected((current) => new Set([...current].filter((id) => usable.has(id))));
    } catch (err) {
      setLoadError(err);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const { regular, fallback } = useMemo(() => {
    const list = slots || [];
    return {
      regular: groupByDay(list.filter((slot) => !slot.fallback), tz),
      fallback: groupByDay(list.filter((slot) => slot.fallback), tz),
    };
  }, [slots, tz]);

  const fallbackVisible = showFallback || Boolean(slots?.some((slot) => slot.fallback && selected.has(slot.id)));

  const toggle = (id) => {
    setError("");
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    if (requireOne && selected.size === 0) {
      setError("Pick at least one time.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const ordered = slots.filter((slot) => selected.has(slot.id)).map((slot) => slot.id);
      const result = await api.saveAvailability(ordered, flex);
      onSaved(result.registration);
    } catch (err) {
      setSaving(false);
      setError(err.message);
      if (err.status === 400) await load();
    }
  };

  if (loadError && !slots) return <ErrorState error={loadError} onRetry={load} />;
  if (!slots) return <Spinner label="Loading interview times" />;

  return (
    <form onSubmit={submit} className="space-y-8">
      {regular.length ? (
        regular.map((day) => <SlotGroup key={day.key} day={day} tz={tz} selected={selected} now={now} onToggle={toggle} />)
      ) : (
        !fallback.length && <Notice>Interview times haven&apos;t been posted yet. Check back soon.</Notice>
      )}

      {slots.length > 0 && <p className="-mt-4 text-xs text-muted">All times are {zoneLabel(slots[0].startsAt, tz)}.</p>}

      {fallback.length > 0 &&
        (fallbackVisible ? (
          <div className="space-y-6 rounded-[30px] border border-gold/40 bg-gold-soft/40 p-5">
            <p className="text-sm text-ink-soft">These extra times are for people who can&apos;t make any of the times above.</p>
            {fallback.map((day) => (
              <SlotGroup key={day.key} day={day} tz={tz} selected={selected} now={now} onToggle={toggle} />
            ))}
          </div>
        ) : (
          <Button variant="ghost" onClick={() => setShowFallback(true)} className="w-full underline underline-offset-4">
            I can&apos;t make any of these times
          </Button>
        ))}

      <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line bg-paper p-4">
        <input type="checkbox" checked={flex} onChange={(event) => setFlex(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-navy" />
        <span className="text-sm leading-relaxed text-ink-soft">
          <span className="font-semibold text-ink">Flex window:</span> I can shift ±{flexMinutes} minutes if needed
        </span>
      </label>

      <Notice tone="error">{error}</Notice>

      <div className="space-y-3">
        <p aria-live="polite" className="text-center font-display text-sm uppercase tracking-[0.14em] text-navy sm:text-right">
          {selected.size ? countLabel(selected.size) : "No times selected yet"}
        </p>
        <div className="flex flex-col gap-3 sm:flex-row-reverse">
          <Button type="submit" disabled={saving} size="lg" className="w-full sm:w-auto">
            {saving ? "Saving..." : submitLabel}
          </Button>
          {onCancel && (
            <Button variant="ghost" onClick={onCancel} className="w-full sm:w-auto">
              Cancel
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
