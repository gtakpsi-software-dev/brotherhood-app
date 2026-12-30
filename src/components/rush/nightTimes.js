const DAY_MS = 24 * 60 * 60 * 1000;

export const addDays = (date, days) => (date ? new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10) : "");

export const toTimes = (startsAt, endsAt) => {
  const [date = "", from = ""] = (startsAt || "").split("T");
  const [last = "", to = ""] = (endsAt || "").split("T");
  const overnight = last === addDays(date, 1) && to <= from;
  return { date: date || last, from, to, endDate: date && last && last !== date && !overnight ? last : "" };
};

export const fromTimes = ({ date, from, to, endDate }) => {
  const last = endDate || (from && to && to <= from ? addDays(date, 1) : date);
  return { startsAt: date && from ? `${date}T${from}` : "", endsAt: last && to ? `${last}T${to}` : "" };
};

const dayText = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

const clockText = (time) => new Date(`2000-01-01T${time}:00Z`).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "UTC" });

export const nightText = ({ date, from, to, endDate }) => {
  if (!date || !from || !to) return "";
  if (endDate) return `${dayText(date)}, ${clockText(from)} to ${dayText(endDate)}, ${clockText(to)}`;
  return `${dayText(date)}, ${clockText(from)} to ${clockText(to)}`;
};

export const nextNight = (nights) => {
  const last = [...nights].reverse().find((n) => n.kind !== "event");
  return {
    kind: "open",
    name: `Night ${nights.filter((n) => n.kind !== "event").length + 1}`,
    date: last?.date ? addDays(last.date, 1) : "",
    from: last?.from || "",
    to: last?.to || "",
    endDate: "",
    location: last?.location || "",
    details: "",
  };
};
