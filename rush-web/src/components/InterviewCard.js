import { dayLabel, timeRange, zoneLabel } from "@/lib/time";

export default function InterviewCard({ season, assigned }) {
  const tz = season?.timezone;
  const where = assigned.locationText || season?.pis?.locationText;
  const email = season?.contactEmail;
  return (
    <section aria-label="Your interview" className="rounded-[30px] bg-navy p-5 text-paper sm:p-7">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-light">Your interview</p>
      <p className="mt-3 text-balance font-display text-2xl uppercase leading-tight tracking-[0.06em] sm:text-3xl">{dayLabel(assigned.startsAt, tz)}</p>
      <p className="mt-1 text-lg text-paper/90">
        {timeRange(assigned.startsAt, assigned.endsAt, tz)} {zoneLabel(assigned.startsAt, tz)}
      </p>
      {where && (
        <p className="mt-4 border-t border-paper/15 pt-4 text-paper">
          <span className="text-paper/70">Where: </span>
          {where}
        </p>
      )}
      {email && (
        <p className="mt-3 text-sm text-paper/70">
          Need a change? Email{" "}
          <a href={`mailto:${email}`} className="underline underline-offset-2">
            {email}
          </a>
          .
        </p>
      )}
    </section>
  );
}
