export function seasonPhase(season, now) {
  if (!season) return "none";
  if (season.status === "closed") return "closed";
  const at = new Date(now || Date.now()).getTime();
  if (season.registrationOpensAt && at < new Date(season.registrationOpensAt).getTime()) return "upcoming";
  if (season.registrationClosesAt && at > new Date(season.registrationClosesAt).getTime()) return "ended";
  return "open";
}

export const canEditInfo = (phase) => phase === "open";

export function formatPhone(value) {
  const digits = phoneDigits(value);
  if (digits.length !== 10) return value || "";
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

export function phoneDigits(value) {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
}

export const withInvitePis = (season, registration) => (season ? { ...season, pis: registration?.invites?.pis || null } : season);

export const invitedToInterview = (registration) => Boolean(registration?.invites?.pis);

export const nightEnd = (night) => new Date(night.endsAt || night.startsAt).getTime();
