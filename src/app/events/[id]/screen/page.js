"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import QRCode from "qrcode";
import { eventsAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import usePoll from "@/components/rush/usePoll";
import { eventTime } from "@/components/points/pointsText";

const POLL_MS = 4000;
const label = "font-display uppercase tracking-[0.18em] text-gold-light";

function useQr(url) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!url) return undefined;
    let alive = true;
    QRCode.toDataURL(url, { errorCorrectionLevel: "M", margin: 2, width: 900, color: { dark: "#001f3a", light: "#ffffff" } })
      .then((data) => alive && setSrc(data))
      .catch(() => alive && setSrc(""));
    return () => {
      alive = false;
    };
  }, [url]);
  return url ? src : "";
}

function Closed({ data }) {
  const early = data.checkIn === "early";
  return (
    <div className="flex aspect-square h-[70vh] flex-col items-center justify-center rounded-[4vh] bg-paper/[0.06] px-[3vw] text-center">
      <p className="font-display text-[6vh] uppercase leading-tight tracking-[0.06em] text-paper">{early ? "Check-in opens soon" : "Check-in closed"}</p>
      <p className="mt-[2vh] text-[3vh] text-paper/70">{early ? `Opens at ${eventTime(data.event.checkInOpensAt)}` : "Ask a host to mark you present."}</p>
    </div>
  );
}

function Screen() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [denied, setDenied] = useState(false);
  const [full, setFull] = useState(false);
  const [showNames, setShowNames] = useState(true);
  const [origin, setOrigin] = useState("");

  useEffect(() => setOrigin(window.location.origin), []);

  const load = useCallback(async () => {
    try {
      const { data: res } = await eventsAPI.screen(id);
      setData(res.data);
      setError("");
    } catch (err) {
      if ([403, 404].includes(err.response?.status)) setDenied(true);
      setError(errorMessage(err, "Reconnecting…"));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);
  usePoll(load, POLL_MS, !denied);

  useEffect(() => {
    if (!data?.refreshInMs) return undefined;
    const timer = setTimeout(load, data.refreshInMs + 250);
    return () => clearTimeout(timer);
  }, [data, load]);

  useEffect(() => {
    const sync = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const url = data?.token && origin ? `${origin}/events/checkin?e=${encodeURIComponent(id)}&t=${encodeURIComponent(data.token)}` : "";
  const qr = useQr(url);

  if (denied) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-navy-deep px-8 text-center text-paper">
        <p className="font-display text-3xl uppercase tracking-[0.08em]">Hosts only</p>
        <p className="mt-3 text-paper/70">{error}</p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-navy-deep px-[4vw] py-[4vh] text-paper">
      <header className="flex items-center justify-between gap-[2vw] pb-[3vh]">
        <p className="font-display text-[2.6vh] uppercase tracking-[0.2em] text-paper/70">
          <span className="text-gold-light">ΑΚΨ</span> · Check-in
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={() => setShowNames((v) => !v)} className="rounded-full border border-paper/30 px-4 py-2 text-xs uppercase tracking-[0.16em] text-paper/70 hover:text-paper">
            {showNames ? "Hide names" : "Show names"}
          </button>
          {!full && (
            <button
              type="button"
              onClick={() => document.documentElement.requestFullscreen?.().catch(() => {})}
              className="rounded-full border border-paper/30 px-4 py-2 text-xs uppercase tracking-[0.16em] text-paper/70 hover:text-paper"
            >
              Full screen
            </button>
          )}
        </div>
      </header>
      {!data ? (
        <div className="flex flex-1 items-center justify-center font-display text-[6vh] uppercase tracking-[0.08em] text-paper/80">{error || "Loading"}</div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-[auto_minmax(0,1fr)] items-center gap-[5vw]">
          {data.checkIn === "open" ? (
            <div className="rounded-[4vh] bg-white p-[2vh]">
              {qr ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qr} alt="Check-in QR code" width={900} height={900} className="block aspect-square h-[66vh] w-auto [image-rendering:pixelated]" />
              ) : (
                <div className="aspect-square h-[66vh] animate-pulse rounded-[2vh] bg-mist" />
              )}
            </div>
          ) : (
            <Closed data={data} />
          )}
          <div className="flex min-h-0 flex-col justify-center self-stretch">
            <p className={`${label} text-[2.6vh]`}>{data.event.location || "Scan to check in"}</p>
            <p className="mt-[1.5vh] font-display text-[8vh] uppercase leading-[0.95] tracking-[0.04em] text-paper">{data.event.name}</p>
            <p className="mt-[2vh] text-[3vh] text-paper/75">Open your phone camera and point it at the code. Sign in if asked.</p>
            <div className="mt-[5vh] flex items-end gap-[2vw]">
              <p className="font-display text-[16vh] leading-none tabular-nums text-paper">{data.count}</p>
              <p className="pb-[2vh] text-[3vh] text-paper/70">checked in</p>
            </div>
            {showNames && data.recent.length > 0 && (
              <ul className="mt-[3vh] min-h-0 space-y-[1vh] overflow-hidden border-t border-paper/20 pt-[3vh] [mask-image:linear-gradient(to_bottom,black_70%,transparent)]">
                {data.recent.map((r) => (
                  <li key={`${r.name}-${r.at}`} className="flex items-baseline justify-between gap-[2vw] text-[3vh]">
                    <span className="truncate text-paper/90">{r.name}</span>
                    <span className="shrink-0 text-[2.2vh] tabular-nums text-paper/50">{eventTime(r.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
      {data && error && <p className="pt-[2vh] text-[2vh] text-paper/60">{error}</p>}
    </div>
  );
}

export default function ScreenPage() {
  return (
    <div className="fixed inset-0 z-[60] overflow-hidden bg-navy-deep">
      <ProtectedRoute role="brother">
        <Screen />
      </ProtectedRoute>
    </div>
  );
}
