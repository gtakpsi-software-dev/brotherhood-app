"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import CheckinQr from "@/components/CheckinQr";
import ClosedNightInvite from "@/components/ClosedNightInvite";
import InterviewCard from "@/components/InterviewCard";
import { useMe } from "@/components/MeShell";
import NightsList from "@/components/NightsList";
import Card from "@/components/ui/Card";
import Notice from "@/components/ui/Notice";
import { invitedToInterview } from "@/lib/season";

function Home() {
  const params = useSearchParams();
  const { season, now, registration, readOnly } = useMe();
  const closedNight = registration.invites?.closedNight;

  return (
    <div className="space-y-5">
      {params.get("welcome") && <Notice tone="success">You&apos;re registered. See you at rush!</Notice>}
      {readOnly && <Notice>Rush is closed for this season, so your registration is read-only.</Notice>}
      {!readOnly && !registration.hasPhoto && (
        <Notice>
          You still need to add a photo.{" "}
          <Link href="/me/photo" className="font-semibold underline underline-offset-4">
            Add one now
          </Link>
        </Notice>
      )}

      <Card title="Check-in">
        <CheckinQr token={registration.checkinToken} />
      </Card>

      <section aria-labelledby="schedule-heading" className="space-y-4 pt-4">
        <h2 id="schedule-heading" className="px-1 font-display text-xl uppercase tracking-[0.1em] text-navy">
          Schedule
        </h2>
        {closedNight && <ClosedNightInvite invite={closedNight} timezone={season?.timezone} />}
        {invitedToInterview(registration) && <InterviewCard season={season} registration={registration} readOnly={readOnly} />}
        <NightsList nights={season?.nights} timezone={season?.timezone} now={now} />
      </section>
    </div>
  );
}

export default function MeHomePage() {
  return (
    <Suspense fallback={null}>
      <Home />
    </Suspense>
  );
}
