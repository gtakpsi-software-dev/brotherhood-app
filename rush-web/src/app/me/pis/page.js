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

  if (loading) return <Page title="Interview times"><Spinner /></Page>;
  if (error) return <Page title="Interview times"><ErrorState error={error} onRetry={retry} /></Page>;
  if (!registration) return <Redirect to="/register" />;

  if (!registration.pisEditable) {
    return (
      <Page title="Interview times">
        <Notice>{registration.pis?.availability?.length ? "Your times are saved." : "Picking times is closed."}</Notice>
        <Button href="/me/profile" variant="outline" className="mt-6 w-full sm:w-auto">
          Back to my profile
        </Button>
      </Page>
    );
  }

  const title = registration.pis?.availability?.length ? "Change your times" : "Pick your times";

  return (
    <Page title={title} description="Pick times you could interview.">
      <div className="space-y-8">
        <PisIntro season={season} />
        <AvailabilityPicker
          season={season}
          registration={registration}
          submitLabel="Save times"
          onSaved={() => router.push("/me/profile")}
          actions={[{ label: "Cancel", href: "/me/profile" }]}
        />
      </div>
    </Page>
  );
}
