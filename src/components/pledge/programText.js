import { formatDeadline } from "@/lib/feedbackFormat";

export const card = "rounded-[26px] border border-line bg-paper sm:rounded-[30px]";
export const heading = "font-display text-sm uppercase tracking-[0.14em] text-ink";
export const sub = "text-xs font-semibold uppercase tracking-[0.18em] text-ink-soft";

const chip = {
  neutral: "border-line bg-paper text-ink-soft",
  gold: "border-gold/40 bg-gold-soft text-gold-deep",
  success: "border-success/30 bg-success/10 text-success",
  danger: "border-danger/30 bg-danger/5 text-danger",
  navy: "border-navy bg-navy text-paper",
};

export const chipClass = (tone) => `inline-flex shrink-0 items-center rounded-full border px-2.5 py-0.5 text-xs ${chip[tone] || chip.neutral}`;

export const TASK_STATUS = {
  todo: { label: "To do", tone: "neutral" },
  missing: { label: "Missing", tone: "danger" },
  submitted: { label: "Handed in", tone: "gold" },
  returned: { label: "Returned", tone: "danger" },
  approved: { label: "Done", tone: "success" },
};

export const SUBMISSION_LABEL = {
  none: "Mark done",
  link: "Link",
  file: "File (PDF, PNG or JPEG)",
  text: "Written answer",
  any: "Link, file or written answer",
};

export const KIND_LABEL = { resume: "Resumes", interview: "Interviews", presentation: "Presentations", coldCall: "Cold calls", other: "Other" };

export const SESSION_STATUS = {
  draft: { label: "Draft", tone: "neutral" },
  live: { label: "Live", tone: "gold" },
  closed: { label: "Closed", tone: "success" },
};

export const PAIR_STATUS = {
  assigned: { label: "Assigned", tone: "neutral" },
  scheduled: { label: "Scheduled", tone: "gold" },
  done: { label: "Done", tone: "success" },
  overdue: { label: "Overdue", tone: "danger" },
};

export const dueLabel = (dueAt) => (dueAt ? `Due ${formatDeadline(dueAt)}` : "No due date");

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const toLocalInput = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const fromLocalInput = (value) => (value ? new Date(value).toISOString() : null);

export const isFeatureOff = (err) => err?.response?.status === 404 && /turned off/i.test(err.response?.data?.message || "");
