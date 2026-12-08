"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { rushAPI } from "@/lib/api";
import usePoll from "./usePoll";

const REFRESH_MS = 30 * 1000;

export default function useEligibility(board) {
  const [byCode, setByCode] = useState(null);

  const load = useCallback(() => {
    rushAPI
      .pisEligibility()
      .then(({ data }) => setByCode(data.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  usePoll(load, REFRESH_MS);

  return useMemo(() => (board && byCode ? { ...board, cards: board.cards.map((c) => ({ ...c, eligible: byCode[c.code] })) } : board), [board, byCode]);
}
