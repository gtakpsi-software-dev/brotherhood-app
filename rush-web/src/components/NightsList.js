import { dayLabel, timeRange, zoneLabel } from "@/lib/time";

export default function NightsList({ nights, timezone, tone = "light" }) {
  if (!nights?.length) return <p className="text-muted">The schedule will be posted soon.</p>;
  const sorted = [...nights].sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
  const tile = tone === "dark" ? "border-paper/15 bg-paper/5 text-paper" : "border-line bg-paper text-ink";
  const soft = tone === "dark" ? "text-paper/75" : "text-ink-soft";

  return (
    <ol className="grid gap-4 sm:grid-cols-2">
      {sorted.map((night) => (
        <li key={night.id} className={`rounded-[30px] border p-5 sm:p-6 ${tile}`}>
          <p className={`text-xs font-semibold uppercase tracking-[0.18em] ${tone === "dark" ? "text-gold-light" : "text-gold-deep"}`}>{dayLabel(night.startsAt, timezone)}</p>
          <h3 className="mt-2 font-display text-lg uppercase tracking-[0.08em]">{night.name}</h3>
          <p className={`mt-1 ${soft}`}>
            {timeRange(night.startsAt, night.endsAt, timezone)} {zoneLabel(night.startsAt, timezone)}
          </p>
          {night.location && <p className={`mt-1 ${soft}`}>{night.location}</p>}
          {night.details && <p className={`mt-3 text-sm leading-relaxed ${soft}`}>{night.details}</p>}
        </li>
      ))}
    </ol>
  );
}
