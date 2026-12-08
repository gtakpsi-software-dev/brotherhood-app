const DEFAULT_TZ = "America/New_York";

const formatter = (timeZone, options) => {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: timeZone || DEFAULT_TZ, ...options });
  } catch {
    return new Intl.DateTimeFormat("en-US", { timeZone: DEFAULT_TZ, ...options });
  }
};

export const dayLabel = (date, tz) => formatter(tz, { weekday: "long", month: "long", day: "numeric" }).format(new Date(date));

export const shortDay = (date, tz) => formatter(tz, { weekday: "short", month: "short", day: "numeric" }).format(new Date(date));

export const dayKey = (date, tz) => formatter(tz, { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(date));

export const timeLabel = (date, tz) => formatter(tz, { hour: "numeric", minute: "2-digit" }).format(new Date(date));

export const zoneLabel = (date, tz) =>
  formatter(tz, { timeZoneName: "short" })
    .formatToParts(new Date(date))
    .find((part) => part.type === "timeZoneName")?.value || "";

export function timeRange(start, end, tz) {
  const fmt = formatter(tz, { hour: "numeric", minute: "2-digit" });
  if (!end) return fmt.format(new Date(start));
  try {
    return fmt.formatRange(new Date(start), new Date(end));
  } catch {
    return `${fmt.format(new Date(start))} – ${fmt.format(new Date(end))}`;
  }
}

export const fullDateTime = (date, tz) =>
  formatter(tz, { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(date));
