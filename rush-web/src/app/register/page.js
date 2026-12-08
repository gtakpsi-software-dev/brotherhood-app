"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import InfoForm from "@/components/InfoForm";
import PhotoCapture from "@/components/PhotoCapture";
import AvailabilityPicker, { PisIntro } from "@/components/AvailabilityPicker";
import Steps from "@/components/Steps";
import Button from "@/components/ui/Button";
import ErrorState from "@/components/ui/ErrorState";
import Notice from "@/components/ui/Notice";
import Page from "@/components/ui/Page";
import Spinner from "@/components/ui/Spinner";
import { seasonPhase } from "@/lib/season";
import usePhotoUrl from "@/lib/usePhotoUrl";
import useRushee from "@/lib/useRushee";

const TITLES = ["Your info", "Your photo", "When can you interview?"];
const DESCRIPTIONS = [
  "Tell us a little about yourself. Brothers see this during rush.",
  "A clear photo of your face helps brothers remember who they met.",
  "Mark every time you could make for your PIS.",
];

function furthestStep(registration) {
  if (!registration) return 0;
  if (!registration.hasPhoto) return 1;
  return 2;
}

function Register() {
  const router = useRouter();
  const params = useSearchParams();
  const { loading, error, retry, season, now, email, registration, setRegistration } = useRushee();
  const photoUrl = usePhotoUrl(registration?.hasPhoto, registration?.photo?.updatedAt);

  const furthest = furthestStep(registration);
  const requested = Number(params.get("step")) - 1;
  const step = Number.isInteger(requested) && requested >= 0 ? Math.min(requested, furthest) : furthest;
  const complete = Boolean(registration?.hasPhoto && (registration?.pis?.availability?.length > 0 || registration?.pisAssigned));

  useEffect(() => {
    if (!loading && !error && complete && !params.get("step")) router.replace("/me");
  }, [loading, error, complete, params, router]);

  const goTo = (index) => router.push(`/register?step=${index + 1}`, { scroll: true });

  if (loading) return <Page title="Register"><Spinner /></Page>;
  if (error) return <Page title="Register"><ErrorState error={error} onRetry={retry} /></Page>;

  const phase = seasonPhase(season, now);
  if (!registration && phase !== "open") {
    const message =
      phase === "upcoming" ? "Registration hasn't opened yet. Check back soon." : phase === "none" ? "Rush registration isn't open yet." : "Registration is closed for this season.";
    return (
      <Page title="Register">
        <Notice>{message}</Notice>
        <Button href="/" variant="outline" className="mt-6 w-full sm:w-auto">
          Back to rush home
        </Button>
      </Page>
    );
  }

  const back = step > 0 && (
    <Button variant="ghost" onClick={() => goTo(step - 1)} className="mt-3 w-full">
      Back
    </Button>
  );

  return (
    <Page eyebrow={season?.name ? `${season.name} Rush` : "Rush"} title={TITLES[step]} description={DESCRIPTIONS[step]}>
      <Steps current={step} />

      {step === 0 && (
        <InfoForm
          season={season}
          email={email}
          registration={registration}
          onSaved={(next) => {
            setRegistration(next);
            goTo(1);
          }}
        />
      )}

      {step === 1 && (
        <>
          <PhotoCapture
            currentUrl={photoUrl}
            saveLabel="Use this photo"
            onSaved={(next) => {
              setRegistration(next);
              goTo(2);
            }}
          />
          {registration?.hasPhoto && (
            <Button variant="outline" onClick={() => goTo(2)} className="mt-3 w-full">
              Keep current photo
            </Button>
          )}
          {back}
        </>
      )}

      {step === 2 && (
        <div className="space-y-8">
          <PisIntro season={season} />
          {registration?.pisEditable ? (
            <AvailabilityPicker
              season={season}
              registration={registration}
              submitLabel="Save and finish"
              requireOne
              onSaved={(next) => {
                setRegistration(next);
                router.replace("/me?welcome=1");
              }}
            />
          ) : (
            <Notice>
              {registration?.pisAssigned ? "Your interview time is set. You can see it on your rush page." : "Interview availability is closed."}
            </Notice>
          )}
          <div>
            {back}
            <Button href="/me" variant="ghost" className="mt-1 w-full text-xs">
              {registration?.pisEditable ? "Pick times later" : "Go to my rush page"}
            </Button>
          </div>
        </div>
      )}
    </Page>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<Spinner />}>
      <Register />
    </Suspense>
  );
}
