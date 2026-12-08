"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

const BASE = process.env.NEXT_PUBLIC_CHECKIN_BASE || "";

export default function CheckinQr({ token }) {
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!token || !BASE) return;
    let alive = true;
    QRCode.toDataURL(`${BASE}${token}`, { errorCorrectionLevel: "M", margin: 2, width: 720, color: { dark: "#000000", light: "#ffffff" } })
      .then((url) => alive && setSrc(url))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [token]);

  if (!token || !BASE || failed) {
    return <p className="text-sm text-muted">Your check-in code isn&apos;t available right now. A brother at the door can find you by name.</p>;
  }

  return (
    <div className="flex flex-col items-center text-center">
      <div className="w-full max-w-[20rem] rounded-3xl bg-white p-3 ring-1 ring-line">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="Your check-in QR code" width={720} height={720} className="aspect-square h-auto w-full [image-rendering:pixelated]" />
        ) : (
          <div className="aspect-square w-full animate-pulse rounded-2xl bg-mist" />
        )}
      </div>
      <p className="mt-4 font-display text-base uppercase tracking-[0.12em] text-navy">Show this at the door each night</p>
      <p className="mt-1 text-sm text-muted">Turn your brightness up so it scans quickly.</p>
    </div>
  );
}
