export const formatPoints = (value) => {
  if (value === null || value === undefined) return "—";
  return Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
};

export const signed = (value) => (value > 0 ? `+${formatPoints(value)}` : formatPoints(value));

export const differenceTone = (value) => (value === null || value === undefined ? "text-muted" : value >= 0 ? "text-success" : "text-danger");

export const newBatchId = () => {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
};

export const eventDay = (date) => new Date(date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

export const eventTime = (date) => new Date(date).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

export const eventWhen = (event) => `${eventDay(event.startsAt)} · ${eventTime(event.startsAt)}–${eventTime(event.endsAt)}`;

export const AUDIENCE_LABEL = { everyone: "Everyone", brothers: "Brothers", pledges: "Pledges" };

export const SOURCE_LABEL = {
  manual: "Added",
  bulk: "Bulk add",
  directorship: "Directorship",
  event: "Event",
  rush: "Rush",
  pis: "PIS",
  oneOnOne: "1:1",
  task: "Pledge task",
  mockInterview: "Mock interview",
};

export const CHECKIN_LABEL = { early: "Check-in not open yet", open: "Check-in open", closed: "Check-in closed" };

export const toLocalInput = (date) => {
  if (!date) return "";
  const d = new Date(date);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const fromLocalInput = (value) => (value ? new Date(value).toISOString() : null);

export const isFeatureOff = (err) => err?.response?.status === 404 && /turned off/i.test(err.response?.data?.message || "");
