"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { cachedLive, loadLive, useLiveUpdates } from "./useLive";

const MAX_AGE = 2 * 60 * 1000;

const visible = (live) => (live?.season && live.can("rush.view") ? live : null);

export default function useRushLive() {
  const { user, isBrother, hasFeature } = useAuth();
  const owner = user?.id || null;
  const enabled = Boolean(owner && isBrother && hasFeature("rush"));
  const pathname = usePathname();
  const [live, setLive] = useState(() => (enabled ? cachedLive(owner) : null));

  const onLive = useCallback((next) => setLive(next), []);
  useLiveUpdates(onLive);

  useEffect(() => {
    if (!enabled) {
      setLive(null);
      return undefined;
    }
    let cancelled = false;
    setLive(cachedLive(owner));
    loadLive(owner, { maxAge: MAX_AGE })
      .then((next) => !cancelled && setLive(next))
      .catch(() => !cancelled && setLive(null));
    return () => {
      cancelled = true;
    };
  }, [enabled, owner, pathname]);

  return enabled ? visible(live) : null;
}
