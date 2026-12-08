"use client";

import { useEffect, useRef, useState } from "react";

const CACHE_MAX = 400;
const cache = new Map();

const remember = (key, promise) => {
  cache.set(key, promise);
  if (cache.size > CACHE_MAX) {
    const [oldest, stale] = cache.entries().next().value;
    cache.delete(oldest);
    stale.then((url) => url && URL.revokeObjectURL(url));
  }
  return promise;
};

const loadPhoto = (key, fetchBlob) => {
  if (cache.has(key)) return cache.get(key);
  const promise = fetchBlob()
    .then(({ data }) => URL.createObjectURL(data))
    .catch(() => {
      cache.delete(key);
      return null;
    });
  return remember(key, promise);
};

export default function useLazyPhoto(key, fetchBlob, enabled, { eager = false } = {}) {
  const ref = useRef(null);
  const [loaded, setLoaded] = useState({ key: null, src: null });
  const fetcher = useRef(fetchBlob);
  fetcher.current = fetchBlob;

  useEffect(() => {
    const node = ref.current;
    if (!enabled || !key || !node) return undefined;
    let cancelled = false;
    const load = () => loadPhoto(key, () => fetcher.current()).then((src) => !cancelled && setLoaded({ key, src }));
    if (eager) {
      load();
      return () => {
        cancelled = true;
      };
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        load();
      },
      { rootMargin: "300px" }
    );
    observer.observe(node);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [key, enabled, eager]);

  return [ref, loaded.key === key ? loaded.src : null];
}
