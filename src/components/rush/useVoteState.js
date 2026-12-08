"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import usePoll from "./usePoll";

const POLL_MS = 1000;

export default function useVoteState() {
  const [state, setState] = useState(null);
  const [error, setError] = useState("");
  const [skew, setSkew] = useState(0);
  const version = useRef(undefined);
  const busy = useRef(false);

  const apply = useCallback((data) => {
    setSkew(new Date(data.now).getTime() - Date.now());
    if (data.unchanged) return;
    version.current = data.version;
    setState((current) => ({ ...current, ...data }));
  }, []);

  const load = useCallback(
    async (full = false) => {
      if (busy.current && !full) return;
      busy.current = true;
      try {
        const { data } = await rushAPI.voteState(full ? undefined : version.current);
        apply(data.data);
        setError("");
      } catch (err) {
        setError(errorMessage(err, "Couldn't reach the vote. Retrying..."));
      } finally {
        busy.current = false;
      }
    },
    [apply]
  );

  useEffect(() => {
    load(true);
  }, [load]);
  usePoll(load, POLL_MS);

  const setMyVote = useCallback((choice) => setState((current) => ({ ...current, myVote: choice })), []);

  return { state, error, skew, apply, setMyVote, reload: () => load(true) };
}
