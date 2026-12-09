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
  const stamp = useRef(undefined);
  const busy = useRef(false);
  const mine = useRef({});
  const latest = useRef(null);

  const apply = useCallback((data) => {
    setSkew(new Date(data.now).getTime() - Date.now());
    if (data.unchanged) return;
    stamp.current = data.stamp ?? data.version;
    const ballotId = data.ballot?.id;
    const next = { ...latest.current, ...data };
    if (ballotId && !data.myVote && mine.current[ballotId]) next.myVote = mine.current[ballotId];
    latest.current = next;
    setState(next);
  }, []);

  const load = useCallback(
    async (full = false) => {
      if (busy.current && !full) return;
      busy.current = true;
      try {
        const { data } = await rushAPI.voteState(full ? undefined : stamp.current);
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

  const setMyVote = useCallback((ballotId, choice) => {
    mine.current[ballotId] = choice;
    latest.current = { ...latest.current, myVote: choice };
    setState(latest.current);
  }, []);

  return { state, latest, error, skew, apply, setMyVote, reload: () => load(true) };
}
