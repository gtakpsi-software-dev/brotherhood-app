"use client";

import { useEffect, useRef, useState } from "react";

const PHOTO_RATIO = 5 / 4;

const best = (count, width, height, gap, caption, max) => {
  let fit = { columns: 1, tile: 0 };
  for (let columns = 1; columns <= count; columns += 1) {
    const rows = Math.ceil(count / columns);
    const byWidth = (width - gap * (columns - 1)) / columns;
    const byHeight = ((height - gap * (rows - 1)) / rows - caption) / PHOTO_RATIO;
    const tile = Math.floor(Math.min(byWidth, byHeight, max));
    if (tile > fit.tile) fit = { columns, tile };
  }
  return fit;
};

export default function useTileGrid(count, { gapVh = 2, captionVh = 0, maxVh = Infinity } = {}) {
  const ref = useRef(null);
  const [fit, setFit] = useState({ columns: 1, tile: 0 });

  useEffect(() => {
    const el = ref.current;
    if (!el || !count) return undefined;
    const measure = () => {
      const vh = window.innerHeight / 100;
      const { width, height } = el.getBoundingClientRect();
      setFit(best(count, width, height, gapVh * vh, captionVh * vh, maxVh * vh));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [count, gapVh, captionVh, maxVh]);

  return [ref, fit];
}
