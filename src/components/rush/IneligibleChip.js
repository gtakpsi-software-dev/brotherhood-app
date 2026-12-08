import { missingFor } from "./pisText";

export default function IneligibleChip({ eligible, compact = false }) {
  const missing = missingFor(eligible);
  if (!missing.length) return null;
  const why = missing.join(", ");
  return (
    <span
      title={`Ineligible so far: ${why}`}
      className={`inline-flex items-center rounded-full border border-danger/30 bg-danger/5 text-danger ${compact ? "px-2 py-0.5 text-[0.7rem] leading-tight" : "px-2.5 py-0.5 text-xs"}`}
    >
      {compact ? "Ineligible so far" : `Ineligible so far · ${why}`}
    </span>
  );
}
