"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import AvailabilityPicker, { PisIntro } from "@/components/AvailabilityPicker";
import InfoForm from "@/components/InfoForm";
import PhotoCapture from "@/components/PhotoCapture";
import Steps from "@/components/Steps";
import Button from "@/components/ui/Button";
import ErrorState from "@/components/ui/ErrorState";
import Notice from "@/components/ui/Notice";
import Page from "@/components/ui/Page";
import Spinner from "@/components/ui/Spinner";
import { seasonPhase } from "@/lib/season";
import usePhotoUrl from "@/lib/usePhotoUrl";
import useRushee from "@/lib/useRushee";

const TITLES = ["Your info", "Your photo", "Interview times"];
const DESCRIPTIONS = [
  "Tell us a little about yourself. Brothers see this during rush.",
  "A clear photo of your face helps brothers remember who they met.",
  "Pick times you could interview.",
];

const furthestStep = (registration) => {
  if (!registration) return 0;
  return registration.hasPhoto && registration.pisEditable ? 2 : 1;
};

function Register() {
  const router = useRouter();
  const params = useSearchParams();
  const { loading, error, retry, season, now, email, registration, setRegistration } = useRushee();
  const photoUrl = usePhotoUrl(registration?.hasPhoto, registration?.photo?.updatedAt);

  const furthest = furthestStep(registration);
  const requested = Number(params.get("step")) - 1;
  const step = Number.isInteger(requested) && requested >= 0 ? Math.min(requested, furthest) : furthest;
  const complete = Boolean(registration?.hasPhoto);

  useEffect(() => {
    if (!loading && !error && complete && !params.get("step")) router.replace("/me");
  }, [loading, error, complete, params, router]);

  const goTo = (index) => router.push(`/register?step=${index + 1}`, { scroll: true });
  const finish = () => router.replace("/me?welcome=1");
  const afterPhoto = (next) => (next?.pisEditable ? goTo(2) : finish());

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
              afterPhoto(next);
            }}
          />
          {registration?.hasPhoto && (
            <Button variant="outline" onClick={() => afterPhoto(registration)} className="mt-3 w-full">
              Keep current photo
            </Button>
          )}
          {back}
        </>
      )}

      {step === 2 && (
        <div className="space-y-8">
          <PisIntro season={season} />
          <AvailabilityPicker
            season={season}
            registration={registration}
            submitLabel="Finish"
            requireOne
            onSaved={(next) => {
              setRegistration(next);
              finish();
            }}
            actions={[
              { label: "Back", onClick: () => goTo(1) },
              { label: "Pick times later", onClick: finish },
            ]}
          />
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
