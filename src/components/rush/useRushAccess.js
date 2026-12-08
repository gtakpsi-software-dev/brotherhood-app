"use client";

import { useEffect, useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";

const FEATURE_OFF = 404;

export default function useRushAccess() {
  const [access, setAccess] = useState({ loading: true, off: false, canManage: false, permissions: {}, error: "" });

  useEffect(() => {
    let cancelled = false;
    rushAPI
      .access()
      .then(({ data }) => !cancelled && setAccess({ loading: false, off: false, canManage: Boolean(data.data.canManage), permissions: data.data.permissions || {}, error: "" }))
      .catch((err) => {
        if (cancelled) return;
        const off = err.response?.status === FEATURE_OFF;
        setAccess({ loading: false, off, canManage: false, permissions: {}, error: off ? "" : errorMessage(err, "Couldn't check your rush access.") });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return access;
}
