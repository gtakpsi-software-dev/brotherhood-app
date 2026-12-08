"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import usePoll from "./usePoll";

const POLL_MS = 1500;

export default function useBidcomRoom() {
  const [room, setRoom] = useState(null);
  const [error, setError] = useState("");
  const version = useRef(undefined);
  const busy = useRef(false);

  const apply = useCallback((data) => {
    if (data.unchanged) return;
    version.current = data.version;
    setRoom(data);
  }, []);

  const load = useCallback(
    async (full = false) => {
      if (busy.current && !full) return;
      busy.current = true;
      try {
        const { data } = await rushAPI.bidcomRoom(full ? undefined : version.current);
        apply(data.data);
        setError("");
      } catch (err) {
        setError(errorMessage(err, "Lost the bid committee room. Retrying..."));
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

  return { room, error, apply, reload: () => load(true) };
}

export const discussedFor = (room, code) => room?.discussed.find((d) => d.code === code) || null;

export const groupOf = (room, n) => room?.meeting?.groups.find((g) => g.n === n) || null;
