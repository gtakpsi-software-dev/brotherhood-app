"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { rushAPI } from "@/lib/api";
import { useAuth } from "@/lib/AuthContext";
import usePoll from "./usePoll";

const POLL_MS = 20000;

const floorOf = (state) => {
  if (!state?.floor) return null;
  if (state.ballot && state.ballot.kind !== "bid") return null;
  return state.floor.id;
};

export default function useFloorNotes(state) {
  const userId = useAuth().user?.id || null;
  const floorId = floorOf(state);
  const version = state?.version;
  const [notes, setNotes] = useState(null);
  const stamp = useRef(null);
  const busy = useRef(false);
  const again = useRef(false);

  const load = useCallback(async () => {
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    try {
      const { data } = await rushAPI.voteFloorNotes(stamp.current);
      if (!data.data.unchanged) {
        stamp.current = data.data.stamp;
        setNotes(data.data);
      }
    } catch {} finally {
      busy.current = false;
      if (again.current) {
        again.current = false;
        load();
      }
    }
  }, []);

  useEffect(() => {
    if (floorId) load();
  }, [floorId, version, load]);
  usePoll(load, POLL_MS, Boolean(floorId));

  return useMemo(() => {
    if (!floorId || notes?.floorId !== floorId || (!notes.comments && !notes.bidcom)) return null;
    return { ...notes, comments: notes.comments && notes.comments.map((c) => ({ ...c, mine: c.author.id === userId })) };
  }, [floorId, notes, userId]);
}
