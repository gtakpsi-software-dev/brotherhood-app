import Button from "./ui/Button";
import { dayLabel, fullDateTime, timeRange, zoneLabel } from "@/lib/time";

function ContactLine({ email, className = "" }) {
  if (!email) return null;
  return (
    <p className={`text-sm ${className}`}>
      Need a change? Email{" "}
      <a href={`mailto:${email}`} className="underline underline-offset-2">
        {email}
      </a>
      .
    </p>
  );
}

function Assigned({ season, assigned }) {
  const tz = season?.timezone;
  const where = assigned.locationText || season?.pis?.locationText;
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
      <ContactLine email={season?.contactEmail} className="mt-3 text-paper/70" />
    </section>
  );
}

export default function InterviewCard({ season, registration, readOnly }) {
  if (registration.pisAssigned) return <Assigned season={season} assigned={registration.pisAssigned} />;

  const tz = season?.timezone;
  const picked = registration.pis?.availability?.length || 0;
  const flexMinutes = season?.pis?.flexWindowMinutes || 30;
  const editable = !readOnly && registration.pisEditable;
  const closesAt = season?.pis?.availabilityClosesAt;
  const closesSoon = editable && closesAt && new Date(closesAt) > new Date();

  let summary;
  if (picked) {
    summary = `You picked ${picked === 1 ? "1 time" : `${picked} times`} you can make`;
    summary += registration.pis.flexWindow ? ` and can shift ${flexMinutes} minutes either way.` : ".";
  } else {
    summary = editable ? "You haven't picked any times yet." : "You didn't pick any times.";
  }

  return (
    <section aria-label="You're invited to interview" className="rounded-[30px] border border-gold/60 bg-gold-soft/60 p-5 sm:p-7">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-deep">PIS</p>
      <h3 className="mt-2 font-display text-2xl uppercase leading-tight tracking-[0.06em] text-navy">You&apos;re invited to interview</h3>
      <p className="mt-3 text-ink">Your PIS is a short interview so we can get to know you outside of a rush setting. Pick every time you can make, and we&apos;ll post your time here.</p>
      <p className="mt-2 text-ink-soft">{summary}</p>
      {closesSoon && (
        <p className="mt-1 text-sm text-muted">
          You can {picked ? "change them" : "pick times"} until {fullDateTime(closesAt, tz)}.
        </p>
      )}
      {editable && (
        <Button href="/me/pis" variant={picked ? "outline" : "primary"} className="mt-5 w-full sm:w-auto">
          {picked ? "Change times" : "Pick times"}
        </Button>
      )}
      {!editable && !readOnly && (
        <div className="mt-4 rounded-2xl bg-paper px-4 py-3">
          <p className="text-sm text-ink">
            {picked ? "Your times are locked in while we set the schedule." : "Picking times is closed now."}
          </p>
          <ContactLine email={season?.contactEmail} className="mt-1 text-ink-soft" />
        </div>
      )}
    </section>
  );
}
