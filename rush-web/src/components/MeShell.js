"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BottomTabs, TopTabs } from "./MeTabs";
import Button from "./ui/Button";
import ErrorState from "./ui/ErrorState";
import Notice from "./ui/Notice";
import Page from "./ui/Page";
import Spinner from "./ui/Spinner";
import { canEditInfo, seasonPhase } from "@/lib/season";
import useRushee from "@/lib/useRushee";

const MeContext = createContext(null);

export const useMe = () => useContext(MeContext);

export default function MeShell({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const { loading, error, retry, season, now, email, registration } = useRushee();
  const [withdrawn, setWithdrawn] = useState(false);

  useEffect(() => {
    if (!loading && !error && !registration && !withdrawn) router.replace("/register");
  }, [loading, error, registration, withdrawn, router]);

  if (withdrawn) {
    return (
      <Page title="You're withdrawn">
        <Notice tone="success">Your registration, photo and any interview times have been deleted.</Notice>
        <Button href="/" variant="outline" className="mt-6 w-full sm:w-auto">
          Back to rush home
        </Button>
      </Page>
    );
  }

  const phase = seasonPhase(season, now);
  const onProfile = pathname === "/me/profile";
  const title = onProfile ? "Your profile" : registration ? `Hi, ${registration.firstName}` : "My rush";

  let body;
  if (error) body = <ErrorState error={error} onRetry={retry} />;
  else if (loading || !registration) body = <Spinner />;
  else {
    const value = { season, now, email, registration, readOnly: phase === "closed", canEdit: canEditInfo(phase), onWithdrawn: () => setWithdrawn(true) };
    body = <MeContext.Provider value={value}>{children}</MeContext.Provider>;
  }

  return (
    <Page eyebrow={season?.name ? `${season.name} Rush` : "Rush"} title={title} tabs={<TopTabs />} wide>
      {body}
      <BottomTabs />
    </Page>
  );
}
