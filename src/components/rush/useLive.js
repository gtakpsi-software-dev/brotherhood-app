"use client";

import { useCallback, useEffect, useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";

const FEATURE_OFF = 404;
let cached = null;

const nightById = (season, id) => season?.nights.find((n) => n.id === id) || null;

const shape = (data) => ({
  ...data,
  can: (permission) => data.permissions.includes(permission),
  tonight: nightById(data.season, data.tonightId),
  commentNight: nightById(data.season, data.commentNightId),
  checkinNight: nightById(data.season, data.checkinNightId),
});

export default function useLive() {
  const [state, setState] = useState(() => ({ loading: !cached, off: false, error: "", live: cached }));

  const refresh = useCallback(async () => {
    try {
      const { data } = await rushAPI.live();
      cached = shape(data.data);
      setState({ loading: false, off: false, error: "", live: cached });
    } catch (err) {
      const off = err.response?.status === FEATURE_OFF;
      setState((current) => ({ ...current, loading: false, off, error: off ? "" : errorMessage(err, "Couldn't load rush.") }));
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { ...state, refresh };
}
