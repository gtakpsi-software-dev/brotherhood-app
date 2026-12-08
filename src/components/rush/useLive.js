"use client";

import { useCallback, useEffect, useState } from "react";
import { rushAPI } from "@/lib/api";
import { useAuth } from "@/lib/AuthContext";
import { errorMessage } from "@/lib/feedbackFormat";

const FEATURE_OFF = 404;

const nightById = (season, id) => season?.nights.find((n) => n.id === id) || null;

const shape = (data) => ({
  ...data,
  can: (permission) => [].concat(permission).some((p) => data.permissions.includes(p)),
  tonight: nightById(data.season, data.tonightId),
  commentNight: nightById(data.season, data.commentNightId),
  checkinNight: nightById(data.season, data.checkinNightId),
});

const store = { owner: null, live: null, at: 0, pending: null };
const listeners = new Set();

const own = (owner) => {
  if (store.owner === owner) return;
  Object.assign(store, { owner, live: null, at: 0, pending: null });
};

export const cachedLive = (owner) => (store.owner === owner ? store.live : null);

export function loadLive(owner, { maxAge = 0 } = {}) {
  own(owner);
  if (store.live && Date.now() - store.at < maxAge) return Promise.resolve(store.live);
  if (store.pending) return store.pending;
  const pending = rushAPI
    .live()
    .then(({ data }) => {
      if (store.pending !== pending) return store.live;
      Object.assign(store, { live: shape(data.data), at: Date.now() });
      listeners.forEach((listener) => listener(store.live));
      return store.live;
    })
    .finally(() => {
      if (store.pending === pending) store.pending = null;
    });
  store.pending = pending;
  return pending;
}

export function useLiveUpdates(onLive) {
  useEffect(() => {
    listeners.add(onLive);
    return () => listeners.delete(onLive);
  }, [onLive]);
}

export default function useLive() {
  const owner = useAuth().user?.id || null;
  const [state, setState] = useState(() => {
    const live = cachedLive(owner);
    return { loading: !live, off: false, error: "", live };
  });

  const onLive = useCallback((live) => setState({ loading: false, off: false, error: "", live }), []);
  useLiveUpdates(onLive);

  const refresh = useCallback(async () => {
    try {
      await loadLive(owner);
    } catch (err) {
      const off = err.response?.status === FEATURE_OFF;
      setState((current) => ({ ...current, loading: false, off, error: off ? "" : errorMessage(err, "Couldn't load rush.") }));
    }
  }, [owner]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { ...state, refresh };
}
