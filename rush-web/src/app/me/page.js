"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import CheckinQr from "@/components/CheckinQr";
import NightsList from "@/components/NightsList";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import ErrorState from "@/components/ui/ErrorState";
import Notice from "@/components/ui/Notice";
import Page from "@/components/ui/Page";
import Spinner from "@/components/ui/Spinner";
import { api, clearToken } from "@/lib/api";
import { canEditInfo, formatPhone, seasonPhase } from "@/lib/season";
import { fullDateTime, timeRange } from "@/lib/time";
import usePhotoUrl from "@/lib/usePhotoUrl";
import useRushee from "@/lib/useRushee";

function InfoList({ registration, email }) {
  const rows = [
    ["Name", `${registration.firstName} ${registration.lastName}`],
    ["Email", email || registration.email],
    ["Phone", formatPhone(registration.phone)],
    ["Where you live", registration.housing],
    ["Major", registration.major],
    ["Pronouns", registration.pronouns || "Not shared"],
    ["Class year", registration.classYear],
    ["Heard about rush from", registration.exposure],
  ];
  return (
    <dl className="divide-y divide-line">
      {rows.map(([label, value]) => (
        <div key={label} className="grid gap-0.5 py-3 first:pt-0 last:pb-0 sm:grid-cols-[11rem_1fr] sm:gap-4">
          <dt className="text-xs uppercase tracking-[0.14em] text-muted">{label}</dt>
          <dd className="break-words text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function PisCard({ season, registration, readOnly }) {
  const tz = season?.timezone;
  const assigned = registration.pisAssigned;
  const picked = registration.pis?.availability?.length || 0;
  const editable = !readOnly && registration.pisEditable;
  const closesAt = season?.pis?.availabilityClosesAt;
  const showCloses = editable && closesAt && new Date(closesAt) > new Date();

  if (assigned) {
    return (
      <Card title="Your interview">
        <p className="font-display text-lg uppercase tracking-[0.06em] text-navy">{fullDateTime(assigned.startsAt, tz)}</p>
        <p className="mt-1 text-sm text-ink-soft">{timeRange(assigned.startsAt, assigned.endsAt, tz)}</p>
        {assigned.locationText && (
          <p className="mt-3 text-ink">
            <span className="font-semibold">Where: </span>
            {assigned.locationText}
          </p>
        )}
      </Card>
    );
  }

  return (
    <Card title="Interview">
      <p className="text-ink">We&apos;ll post your interview time here.</p>
      <p className="mt-2 text-sm text-ink-soft">
        {picked ? `You picked ${picked === 1 ? "1 time" : `${picked} times`} you can make.` : "You haven't picked any times you can make yet."}
        {picked > 0 && registration.pis.flexWindow && ` You can shift ±${season?.pis?.flexWindowMinutes || 30} minutes.`}
      </p>
      {showCloses && <p className="mt-2 text-sm text-ink-soft">You can change your picks until {fullDateTime(closesAt, tz)}.</p>}
      {editable ? (
        <Button href="/me/pis" variant={picked ? "outline" : "primary"} className="mt-4 w-full sm:w-auto">
          {picked ? "Change availability" : "Pick times"}
        </Button>
      ) : (
        !readOnly && (
          <p className="mt-2 text-sm text-ink-soft">
            Availability is closed.
            {season?.contactEmail && (
              <>
                {" "}Need a change? Email{" "}
                <a href={`mailto:${season.contactEmail}`} className="underline underline-offset-2">
                  {season.contactEmail}
                </a>
                .
              </>
            )}
          </p>
        )
      )}
    </Card>
  );
}

function Withdraw({ onDone }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const withdraw = async () => {
    setBusy(true);
    setError("");
    try {
      await api.withdraw();
      clearToken();
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  if (!confirming) {
    return (
      <Button variant="danger-outline" onClick={() => setConfirming(true)} className="w-full sm:w-auto">
        Withdraw and delete my information
      </Button>
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border border-danger/20 bg-danger/5 p-4" role="group" aria-label="Confirm withdrawal">
      <p className="text-sm leading-relaxed text-ink">
        This withdraws you from rush and permanently deletes your registration, photo and interview availability. It can&apos;t be undone.
      </p>
      <Notice tone="error">{error}</Notice>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button variant="danger" onClick={withdraw} disabled={busy} className="w-full sm:w-auto">
          {busy ? "Deleting..." : "Yes, delete everything"}
        </Button>
        <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy} className="w-full sm:w-auto">
          Keep my registration
        </Button>
      </div>
    </div>
  );
}

function Me() {
  const router = useRouter();
  const params = useSearchParams();
  const { loading, error, retry, season, now, email, registration } = useRushee();
  const photoUrl = usePhotoUrl(registration?.hasPhoto, registration?.photo?.updatedAt);
  const [withdrawn, setWithdrawn] = useState(false);

  useEffect(() => {
    if (!loading && !error && !registration && !withdrawn) router.replace("/register");
  }, [loading, error, registration, withdrawn, router]);

  const signOut = () => {
    clearToken();
    router.replace("/");
  };

  if (withdrawn) {
    return (
      <Page title="You're withdrawn">
        <Notice tone="success">Your registration, photo and interview availability have been deleted.</Notice>
        <Button href="/" variant="outline" className="mt-6 w-full sm:w-auto">
          Back to rush home
        </Button>
      </Page>
    );
  }

  if (loading || (!error && !registration)) return <Page title="My registration"><Spinner /></Page>;
  if (error) return <Page title="My registration"><ErrorState error={error} onRetry={retry} /></Page>;

  const phase = seasonPhase(season, now);
  const readOnly = phase === "closed";
  const editable = canEditInfo(phase);

  return (
    <Page eyebrow={season?.name ? `${season.name} Rush` : "Rush"} title={`Hi, ${registration.firstName}`} wide>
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

        <PisCard season={season} registration={registration} readOnly={readOnly} />

        <Card title="Photo">
          <div className="flex items-center gap-5">
            <div className="h-28 w-21 shrink-0 overflow-hidden rounded-2xl bg-mist ring-1 ring-line">
              {photoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photoUrl} alt="Your rush photo" className="h-full w-full object-cover" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-ink-soft">{registration.hasPhoto ? "Brothers see this photo during rush." : "No photo yet."}</p>
              {!readOnly && (
                <Button href="/me/photo" variant="outline" size="sm" className="mt-3">
                  {registration.hasPhoto ? "Retake photo" : "Add photo"}
                </Button>
              )}
            </div>
          </div>
        </Card>

        <Card
          title="Your info"
          action={
            editable && (
              <Button href="/me/edit" variant="ghost" size="sm" className="-my-2 -mr-3">
                Edit
              </Button>
            )
          }
        >
          <InfoList registration={registration} email={email} />
        </Card>

        {season?.nights?.length > 0 && (
          <Card title="Schedule">
            <NightsList nights={season.nights} timezone={season.timezone} />
          </Card>
        )}

        <Card title="Account">
          <div className="flex flex-col gap-3">
            <Button variant="outline" onClick={signOut} className="w-full sm:w-auto sm:self-start">
              Sign out
            </Button>
            <div className="border-t border-line pt-4">
              <Withdraw onDone={() => setWithdrawn(true)} />
              <p className="mt-3 text-xs text-muted">
                Everything is deleted after rush anyway. See{" "}
                <Link href="/privacy" className="underline underline-offset-2">
                  privacy
                </Link>
                .
              </p>
            </div>
          </div>
        </Card>
      </div>
    </Page>
  );
}

export default function MePage() {
  return (
    <Suspense fallback={<Spinner />}>
      <Me />
    </Suspense>
  );
}
