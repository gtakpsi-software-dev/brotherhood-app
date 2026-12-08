"use client";

import { useCallback, useState } from "react";

const KEY = "rushShowNames";

const read = () => {
  try {
    return window.sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

export default function useShowNames(allowed) {
  const [show, setShow] = useState(() => typeof window !== "undefined" && read());
  const toggle = useCallback(() => {
    setShow((current) => {
      try {
        window.sessionStorage.setItem(KEY, current ? "0" : "1");
      } catch {}
      return !current;
    });
  }, []);
  return [Boolean(allowed) && show, toggle];
}
