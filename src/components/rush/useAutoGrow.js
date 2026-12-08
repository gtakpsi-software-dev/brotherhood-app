"use client";

import { useLayoutEffect, useRef } from "react";

export default function useAutoGrow(value, enabled = true) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!enabled || !el) return undefined;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [value, enabled]);

  return ref;
}
