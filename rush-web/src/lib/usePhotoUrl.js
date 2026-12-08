"use client";

import { useEffect, useState } from "react";
import { api } from "./api";

export default function usePhotoUrl(hasPhoto, version) {
  const [url, setUrl] = useState("");

  useEffect(() => {
    if (!hasPhoto) {
      setUrl("");
      return;
    }
    let alive = true;
    let objectUrl = "";
    api
      .photo()
      .then((blob) => {
        if (!alive) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => alive && setUrl(""));
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [hasPhoto, version]);

  return url;
}
