import { dayKey, formatInZone, formatTime } from "@/lib/zonedTime";

export const groupByDay = (slots, timezone) =>
  slots.reduce((days, slot) => {
    const key = dayKey(slot.startsAt, timezone);
    const last = days[days.length - 1];
    if (last?.key === key) return [...days.slice(0, -1), { ...last, slots: [...last.slots, slot] }];
    return [...days, { key, label: formatInZone(slot.startsAt, timezone, { weekday: "long", month: "short", day: "numeric" }), slots: [slot] }];
  }, []);

export const slotTime = (slot, timezone) => `${formatTime(slot.startsAt, timezone)} – ${formatTime(slot.endsAt, timezone)}`;

export const slotWhen = (slot, timezone) =>
  `${formatInZone(slot.startsAt, timezone, { weekday: "short", month: "short", day: "numeric" })} · ${slotTime(slot, timezone)}`;

export const PIS_STATUS = {
  scheduled: { label: "Upcoming", className: "border-line bg-paper text-ink-soft" },
  completed: { label: "Done", className: "border-success/30 bg-success/10 text-success" },
  noShow: { label: "No-show", className: "border-danger/30 bg-danger/5 text-danger" },
};

export const missingFor = (eligible) =>
  eligible ? [!eligible.openNight && "no open night", !eligible.pis && "no PIS"].filter(Boolean) : [];
