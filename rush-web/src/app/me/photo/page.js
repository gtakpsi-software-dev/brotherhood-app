"use client";

import { useRouter } from "next/navigation";
import PhotoCapture from "@/components/PhotoCapture";
import Redirect from "@/components/Redirect";
import ErrorState from "@/components/ui/ErrorState";
import Page from "@/components/ui/Page";
import Spinner from "@/components/ui/Spinner";
import usePhotoUrl from "@/lib/usePhotoUrl";
import useRushee from "@/lib/useRushee";

export default function PhotoPage() {
  const router = useRouter();
  const { loading, error, retry, registration } = useRushee();
  const photoUrl = usePhotoUrl(registration?.hasPhoto, registration?.photo?.updatedAt);

  if (loading) return <Page title="Your photo"><Spinner /></Page>;
  if (error) return <Page title="Your photo"><ErrorState error={error} onRetry={retry} /></Page>;
  if (!registration) return <Redirect to="/register" />;

  return (
    <Page title="Your photo" description="A clear photo of your face helps brothers remember who they met.">
      <PhotoCapture currentUrl={photoUrl} saveLabel="Save photo" onSaved={() => router.push("/me/profile")} onCancel={() => router.push("/me/profile")} />
    </Page>
  );
}
