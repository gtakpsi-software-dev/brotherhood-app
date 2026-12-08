const WALL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

const pad = (n) => String(n).padStart(2, "0");

const partsAt = (ms, timeZone) =>
  Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(new Date(ms))
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, Number(p.value)])
  );

const offsetAt = (ms, timeZone) => {
  const p = partsAt(ms, timeZone);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
};

export const wallToIso = (wall, timeZone) => {
  const match = WALL.exec(wall || "");
  if (!match) return null;
  const [y, mo, d, h, mi] = match.slice(1).map(Number);
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);
  const guess = asUtc - offsetAt(asUtc, timeZone);
  return new Date(asUtc - offsetAt(guess, timeZone)).toISOString();
};

export const isoToWall = (iso, timeZone) => {
  if (!iso) return "";
  const p = partsAt(new Date(iso).getTime(), timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
};

export const dayKey = (iso, timeZone) => isoToWall(iso, timeZone).slice(0, 10);

export const formatInZone = (iso, timeZone, options = {}) =>
  iso ? new Date(iso).toLocaleString("en-US", { timeZone, ...options }) : "";

export const formatWhen = (iso, timeZone) =>
  formatInZone(iso, timeZone, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export const formatTime = (iso, timeZone) => formatInZone(iso, timeZone, { hour: "numeric", minute: "2-digit" });

export const zoneName = (iso, timeZone) =>
  new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" })
    .formatToParts(iso ? new Date(iso) : new Date())
    .find((p) => p.type === "timeZoneName")?.value || timeZone;
