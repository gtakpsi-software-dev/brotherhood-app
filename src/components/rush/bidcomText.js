export const FLAG_REASONS = [
  { value: "vague", label: "Too vague" },
  { value: "inconsistent", label: "Inconsistent" },
  { value: "inappropriate", label: "Inappropriate" },
  { value: "other", label: "Other" },
];

export const reasonLabel = (reason) => FLAG_REASONS.find((r) => r.value === reason)?.label || "Other";

export const REVIEW_STATUS = {
  none: { label: "No summary", className: "border-line bg-mist text-muted" },
  inProgress: { label: "In progress", className: "border-gold/50 bg-gold-soft text-gold-deep" },
  placed: { label: "Placed", className: "border-success/30 bg-success/10 text-success" },
};

export const TAG_COLORS = {
  navy: "bg-navy text-paper",
  gold: "bg-gold-soft text-gold-deep border border-gold/50",
  green: "bg-success/10 text-success border border-success/30",
  red: "bg-danger/10 text-danger border border-danger/30",
  orange: "bg-[#ee8434]/15 text-[#9a4a0c] border border-[#ee8434]/40",
  blue: "bg-[#2f6fb3]/10 text-[#1f4f85] border border-[#2f6fb3]/30",
  purple: "bg-[#7a4fb3]/10 text-[#583487] border border-[#7a4fb3]/30",
  gray: "bg-mist text-ink-soft border border-line",
};

export const displayName = (rushee) => {
  const name = [rushee.firstName, rushee.lastName].filter(Boolean).join(" ");
  return name || rushee.code;
};

export const facts = (rushee) => [rushee.pronouns, rushee.major, rushee.classYear && `${rushee.classYear} year`].filter(Boolean).join(" · ");

export const columnLabel = (columns, key) => columns.find((c) => c.key === key)?.label || key;
