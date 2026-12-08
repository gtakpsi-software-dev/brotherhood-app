"use client";

import { useRouter } from "next/navigation";
import AvailabilityPicker, { PisIntro } from "@/components/AvailabilityPicker";
import Redirect from "@/components/Redirect";
import Button from "@/components/ui/Button";
import ErrorState from "@/components/ui/ErrorState";
import Notice from "@/components/ui/Notice";
import Page from "@/components/ui/Page";
import Spinner from "@/components/ui/Spinner";
import useRushee from "@/lib/useRushee";

export default function PisPage() {
  const router = useRouter();
  const { loading, error, retry, season, registration } = useRushee();

  if (loading) return <Page title="Change availability"><Spinner /></Page>;
  if (error) return <Page title="Change availability"><ErrorState error={error} onRetry={retry} /></Page>;
  if (!registration) return <Redirect to="/register" />;

  if (!registration.pisEditable) {
    return (
      <Page title="Change availability">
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

  return (
    <Page title="Change availability" description="Mark every time you could make for your PIS.">
      <div className="space-y-8">
        <PisIntro season={season} />
        <AvailabilityPicker season={season} registration={registration} onSaved={() => router.push("/me")} onCancel={() => router.push("/me")} />
      </div>
    </Page>
  );
}
