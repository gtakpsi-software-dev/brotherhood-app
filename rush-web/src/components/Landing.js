"use client";

import { useEffect, useState } from "react";
import { getToken } from "@/lib/api";
import { seasonPhase } from "@/lib/season";
import { fullDateTime } from "@/lib/time";
import useSeason from "@/lib/useSeason";
import NightsList from "./NightsList";
import Button from "./ui/Button";

const STEPS = [
  ["Register", "Sign in with your email, fill in a short form, add a photo and pick times you could interview."],
  ["Come to the nights", "Meet the brothers and other rushees. Show the QR code from this site at the door."],
  ["Check your rush page", "Your schedule and anything else for you shows up there as rush goes on."],
];

function Hero({ season, now, loading, error, retry, signedIn }) {
  const phase = seasonPhase(season, now);
  const title = season?.name ? `${season.name} Rush` : "Rush";
  const tz = season?.timezone;

  let status = null;
  let actions = null;

  if (signedIn) {
    actions = (
      <Button href="/me" variant="gold" size="lg" className="w-full sm:w-auto">
        My registration
      </Button>
    );
  } else if (phase === "open") {
    actions = (
      <>
        <Button href="/login" variant="gold" size="lg" className="w-full sm:w-auto">
          Register
        </Button>
        <Button href="/login" variant="light" size="lg" className="w-full sm:w-auto">
          Sign in
        </Button>
      </>
    );
  } else if (phase !== "none") {
    actions = (
      <Button href="/login" variant="light" size="lg" className="w-full sm:w-auto">
        Sign in
      </Button>
    );
  }

  if (loading) status = <span className="inline-block h-5 w-48 animate-pulse rounded-full bg-paper/15" />;
  else if (error)
    status = (
      <>
        <span className="block">{error.message}</span>
        <button type="button" onClick={retry} className="mt-2 min-h-11 font-display text-sm uppercase tracking-[0.14em] text-gold-light underline underline-offset-4">
          Try again
        </button>
      </>
    );
  else if (phase === "none") status = "Rush registration isn't open yet. Check back soon.";
  else if (phase === "upcoming") status = `Registration opens ${fullDateTime(season.registrationOpensAt, tz)}.`;
  else if (phase === "open" && season.registrationClosesAt) status = `Registration is open until ${fullDateTime(season.registrationClosesAt, tz)}.`;
  else if (phase === "ended") status = "Registration has closed. Already registered? Sign in to see your check-in code and schedule.";
  else if (phase === "closed") status = "Rush is closed for this season. You can still sign in to view your registration.";

  return (
    <section className="relative isolate overflow-hidden bg-navy-deep text-paper">
      <div aria-hidden className="absolute inset-0 -z-10">
        <picture className="block h-full w-full">
          <source media="(min-width: 1024px)" type="image/webp" srcSet="/landing/tower-wide.webp" />
          <source media="(min-width: 1024px)" srcSet="/landing/tower-wide.jpg" />
          <source type="image/webp" srcSet="/landing/tower-phone.webp" />
          <img src="/landing/tower-phone.jpg" alt="" width={1100} height={1150} fetchPriority="high" decoding="async" className="h-full w-full object-cover object-top opacity-45" />
        </picture>
      </div>
      <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(0,31,58,0.55)_0%,rgba(0,31,58,0.35)_40%,var(--color-navy-deep)_100%)]" />
      <div className="mx-auto max-w-3xl px-safe pb-14 pt-16 sm:pb-20 sm:pt-24">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-gold-light sm:text-sm">Alpha Kappa Psi · Georgia Tech</p>
        <h1 className="mt-3 font-display text-4xl uppercase leading-tight tracking-[0.08em] sm:text-6xl">{title}</h1>
        <p className="mt-5 min-h-6 max-w-xl text-paper/85 sm:text-lg" aria-live="polite">
          {status}
        </p>
        {actions && <div className="mt-8 flex flex-col gap-3 sm:flex-row">{actions}</div>}
      </div>
    </section>
  );
}

export default function Landing() {
  const { loading, season, now, error, retry } = useSeason();
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => setSignedIn(Boolean(getToken())), []);

  return (
    <>
      <Hero season={season} now={now} loading={loading} error={error} retry={retry} signedIn={signedIn} />

      <section className="bg-paper">
        <div className="mx-auto max-w-3xl px-safe py-12 sm:py-16">
          <h2 className="font-display text-xl uppercase tracking-[0.12em] text-navy sm:text-2xl">What is rush?</h2>
          <p className="mt-4 leading-relaxed text-ink-soft sm:text-lg">
            Alpha Kappa Psi is a co-ed professional business fraternity, and Epsilon Sigma is its Georgia Tech chapter. Rush is a few nights where you meet the brothers, learn what we do and
            see whether it fits you. Every major is welcome and no business background is needed.
          </p>
          <ol className="mt-8 grid gap-4 sm:grid-cols-3">
            {STEPS.map(([title, body], index) => (
              <li key={title} className="rounded-[30px] border border-line bg-mist p-5">
                <p className="font-display text-sm text-gold-deep">0{index + 1}</p>
                <h3 className="mt-1 font-display text-base uppercase tracking-[0.1em] text-navy">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-soft">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {season && (
        <section className="bg-mist">
          <div className="mx-auto max-w-3xl px-safe py-12 sm:py-16">
            <h2 className="mb-6 font-display text-xl uppercase tracking-[0.12em] text-navy sm:text-2xl">Schedule</h2>
            <NightsList nights={season.nights} timezone={season.timezone} now={now} />
          </div>
        </section>
      )}

      {season?.contactEmail && (
        <section className="border-b border-paper/10 bg-charcoal text-paper">
          <div className="mx-auto max-w-3xl px-safe py-10">
            <h2 className="font-display text-base uppercase tracking-[0.14em] text-gold-light">Questions?</h2>
            <p className="mt-2 text-paper/85">
              Email{" "}
              <a href={`mailto:${season.contactEmail}`} className="break-all underline underline-offset-4 hover:text-gold-light">
                {season.contactEmail}
              </a>
            </p>
          </div>
        </section>
      )}
    </>
  );
}
