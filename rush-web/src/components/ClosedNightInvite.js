import { dayLabel, timeRange, zoneLabel } from "@/lib/time";

export default function ClosedNightInvite({ invite, timezone }) {
  return (
    <section aria-label={`You're invited to ${invite.name}`} className="relative overflow-hidden rounded-[30px] border border-gold/70 bg-navy p-6 text-paper sm:p-8">
      <div aria-hidden className="absolute inset-x-0 top-0 h-1.5 bg-gold" />
      <div aria-hidden className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full border border-gold/25" />
      <p className="text-xs font-semibold uppercase tracking-[0.24em] text-gold-light">You&apos;re invited to</p>
      <h3 className="mt-2 text-balance font-display text-3xl uppercase leading-tight tracking-[0.08em] text-paper sm:text-4xl">{invite.name}</h3>
      {invite.startsAt && (
        <div className="mt-5 border-t border-gold/30 pt-4">
          <p className="font-display text-lg uppercase tracking-[0.08em] text-gold-light">{dayLabel(invite.startsAt, timezone)}</p>
          <p className="mt-0.5 text-paper/90">
            {timeRange(invite.startsAt, invite.endsAt, timezone)} {zoneLabel(invite.startsAt, timezone)}
          </p>
        </div>
      )}
      {invite.location && (
        <p className="mt-3 text-paper">
          <span className="text-paper/70">Where: </span>
          {invite.location}
        </p>
      )}
      {invite.details && <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-paper/80">{invite.details}</p>}
    </section>
  );
}
