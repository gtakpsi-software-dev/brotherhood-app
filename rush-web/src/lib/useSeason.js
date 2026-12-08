"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

export default function useSeason() {
  const [state, setState] = useState({ loading: true, season: null, emailDomains: [], now: null, error: null });

  const load = useCallback(async () => {
    setState((current) => ({ ...current, loading: true, error: null }));
    try {
      const { season, emailDomains, now } = await api.season();
      setState({ loading: false, season: season || null, emailDomains: emailDomains || [], now, error: null });
    } catch (error) {
      setState({ loading: false, season: null, emailDomains: [], now: null, error });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { ...state, retry: load };
}
