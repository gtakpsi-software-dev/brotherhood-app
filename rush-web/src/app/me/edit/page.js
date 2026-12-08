"use client";

import { useRouter } from "next/navigation";
import InfoForm from "@/components/InfoForm";
import Button from "@/components/ui/Button";
import Redirect from "@/components/Redirect";
import ErrorState from "@/components/ui/ErrorState";
import Notice from "@/components/ui/Notice";
import Page from "@/components/ui/Page";
import Spinner from "@/components/ui/Spinner";
import { canEditInfo, seasonPhase } from "@/lib/season";
import useRushee from "@/lib/useRushee";

export default function EditInfoPage() {
  const router = useRouter();
  const { loading, error, retry, season, now, email, registration } = useRushee();

  if (loading) return <Page title="Edit your info"><Spinner /></Page>;
  if (error) return <Page title="Edit your info"><ErrorState error={error} onRetry={retry} /></Page>;
  if (!registration) return <Redirect to="/register" />;

  if (!canEditInfo(seasonPhase(season, now))) {
    return (
      <Page title="Edit your info">
        <Notice>Registration has closed, so your info can&apos;t be changed here anymore. Email the chapter if something is wrong.</Notice>
        <Button href="/me/profile" variant="outline" className="mt-6 w-full sm:w-auto">
          Back
        </Button>
      </Page>
    );
  }

  return (
    <Page title="Edit your info">
      <InfoForm
        season={season}
        email={email}
        registration={registration}
        submitLabel="Save changes"
        onSaved={() => router.push("/me/profile")}
        onCancel={() => router.push("/me/profile")}
      />
    </Page>
  );
}
