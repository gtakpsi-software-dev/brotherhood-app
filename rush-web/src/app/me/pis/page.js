"use client";

import { useRouter } from "next/navigation";
import AvailabilityPicker, { PisIntro } from "@/components/AvailabilityPicker";
import Redirect from "@/components/Redirect";
import Button from "@/components/ui/Button";
import ErrorState from "@/components/ui/ErrorState";
import Notice from "@/components/ui/Notice";
import Page from "@/components/ui/Page";
import Spinner from "@/components/ui/Spinner";
import { invitedToInterview } from "@/lib/season";
import useRushee from "@/lib/useRushee";

export default function PisPage() {
  const router = useRouter();
  const { loading, error, retry, season, registration } = useRushee();

  if (loading) return <Page title="Interview times"><Spinner /></Page>;
  if (error) return <Page title="Interview times"><ErrorState error={error} onRetry={retry} /></Page>;
  if (!registration) return <Redirect to="/register" />;
  if (!invitedToInterview(registration)) return <Redirect to="/me" />;

  if (!registration.pisEditable) {
    return (
      <Page title="Interview times">
        <Notice>
          {registration.pisAssigned
            ? "Your interview time is set, so availability can't be changed here. Email the chapter if you need a different time."
            : "Interview availability is closed. Email the chapter if you need to change it."}
        </Notice>
        <Button href="/me" variant="outline" className="mt-6 w-full sm:w-auto">
          Back to my rush page
        </Button>
      </Page>
    );
  }

  const title = registration.pis?.availability?.length ? "Change your times" : "Pick your times";

  return (
    <Page title={title} description="Mark every time you could make for your PIS.">
      <div className="space-y-8">
        <PisIntro season={season} />
        <AvailabilityPicker
          season={season}
          registration={registration}
          onSaved={() => router.push("/me")}
          actions={[{ label: "Cancel", href: "/me" }]}
        />
      </div>
    </Page>
  );
}
