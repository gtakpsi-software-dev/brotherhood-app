"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, getToken } from "./api";

export default function useRushee() {
  const router = useRouter();
  const [state, setState] = useState({ loading: true, error: null, season: null, now: null, email: "", registration: null });

  const load = useCallback(async () => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    setState((current) => ({ ...current, loading: true, error: null }));
    try {
      const [me, publicInfo] = await Promise.all([api.me(), api.season()]);
      setState({
        loading: false,
        error: null,
        season: publicInfo.season || null,
        now: publicInfo.now,
        email: me.email,
        registration: me.registration || null,
      });
    } catch (error) {
      if (error.status === 401) return;
      setState((current) => ({ ...current, loading: false, error }));
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  const setRegistration = useCallback((registration) => setState((current) => ({ ...current, registration })), []);

  return { ...state, retry: load, setRegistration };
}
