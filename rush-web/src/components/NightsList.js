import { nightEnd } from "@/lib/season";
import { dayLabel, shortDay, timeRange, zoneLabel } from "@/lib/time";

const KIND_LABEL = { event: "Event", open: "Rush night" };

function Kind({ kind }) {
  const event = kind === "event";
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[0.7rem] font-semibold uppercase tracking-[0.12em] ${event ? "bg-gold-soft text-gold-deep" : "bg-navy text-paper"}`}>
      {KIND_LABEL[kind] || KIND_LABEL.open}
    </span>
  );
}

function Upcoming({ night, timezone }) {
  return (
    <li className="rounded-[30px] border border-line bg-paper p-5 text-ink sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <p className="pt-0.5 text-xs font-semibold uppercase tracking-[0.18em] text-gold-deep">{dayLabel(night.startsAt, timezone)}</p>
        <Kind kind={night.kind} />
      </div>
      <h3 className="mt-2 font-display text-lg uppercase tracking-[0.08em]">{night.name}</h3>
      <p className="mt-1 text-ink-soft">
        {timeRange(night.startsAt, night.endsAt, timezone)} {zoneLabel(night.startsAt, timezone)}
      </p>
      {night.location && <p className="mt-1 text-ink-soft">{night.location}</p>}
      {night.details && <p className="mt-3 text-sm leading-relaxed text-ink-soft">{night.details}</p>}
    </li>
  );
}

export default function NightsList({ nights, timezone, now }) {
  if (!nights?.length) return <p className="text-muted">The schedule will be posted soon.</p>;
  const at = new Date(now || Date.now()).getTime();
  const sorted = [...nights].sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
  const upcoming = sorted.filter((n) => nightEnd(n) >= at);
  const past = sorted.filter((n) => nightEnd(n) < at);

  return (
    <div className="space-y-4">
      {upcoming.length ? (
        <ol className="grid gap-4 sm:grid-cols-2">
          {upcoming.map((night) => (
            <Upcoming key={night.id} night={night} timezone={timezone} />
          ))}
        </ol>
      ) : (
        <p className="px-1 text-muted">Nothing else is on the schedule right now.</p>
      )}
      {past.length > 0 && (
        <details className="group rounded-[24px] border border-line/80 bg-paper/50 px-5 py-1">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm text-muted [&::-webkit-details-marker]:hidden">
            <span>
              Earlier <span className="tabular-nums">({past.length})</span>
            </span>
            <svg aria-hidden viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4 transition-transform group-open:rotate-180">
              <path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </summary>
          <ol className="divide-y divide-line/80 pb-2">
            {[...past].reverse().map((night) => (
              <li key={night.id} className="flex items-baseline justify-between gap-3 py-2.5 text-sm text-muted">
                <span className="min-w-0 truncate">{night.name}</span>
                <span className="shrink-0">
                  {shortDay(night.startsAt, timezone)} · {KIND_LABEL[night.kind] || KIND_LABEL.open}
                </span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
