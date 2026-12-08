"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { pledgeProgramAPI } from "@/lib/pledgeProgramApi";
import { errorMessage } from "@/lib/feedbackFormat";
import usePoll from "@/components/rush/usePoll";

const SHEET_MS = 1500;
const DETAIL_MS = 5000;

export function useSessionDetail(id) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState({ message: "", status: 0 });

  const load = useCallback(async () => {
    try {
      const { data } = await pledgeProgramAPI.session(id);
      setDetail(data.data);
      setError({ message: "", status: 0 });
    } catch (err) {
      setError({ message: errorMessage(err, "Couldn't load this session."), status: err.response?.status || 0 });
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);
  usePoll(load, DETAIL_MS, error.status !== 403 && error.status !== 404);

  return { detail, setDetail, error, reload: load };
}

export function useSessionSheet(id, pledgeId, onPointer) {
  const [doc, setDoc] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState("");
  const rev = useRef(undefined);
  const skew = useRef(0);
  const busy = useRef(false);
  const current = useRef(pledgeId);
  const pointer = useRef(onPointer);
  pointer.current = onPointer;

  const clock = (serverNow) => {
    skew.current = new Date(serverNow).getTime() - Date.now();
    setNow(Date.now() + skew.current);
  };

  const apply = useCallback((next) => {
    if (!next || next.pledgeId !== current.current) return;
    rev.current = next.rev;
    clock(next.now);
    setDoc(next);
    pointer.current?.(next.currentPledgeId, next.status);
  }, []);

  const poll = useCallback(async () => {
    if (!pledgeId || busy.current) return;
    busy.current = true;
    try {
      const { data } = await pledgeProgramAPI.sheet(id, pledgeId, rev.current);
      if (pledgeId !== current.current) return;
      if (data.data.unchanged) {
        clock(data.data.now);
        pointer.current?.(data.data.currentPledgeId, data.data.status);
      } else apply(data.data);
      setError("");
    } catch (err) {
      setError(errorMessage(err, "Lost connection. Retrying..."));
    } finally {
      busy.current = false;
    }
  }, [id, pledgeId, apply]);

  useEffect(() => {
    current.current = pledgeId;
    rev.current = undefined;
    busy.current = false;
    setDoc(null);
    poll();
  }, [pledgeId, poll]);
  usePoll(poll, SHEET_MS, Boolean(pledgeId));

  return { doc, now, error, apply };
}
