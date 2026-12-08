"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CheckCircleIcon, ClockIcon, ExclamationTriangleIcon } from "@heroicons/react/24/solid";
import { SignalSlashIcon, VideoCameraIcon, VideoCameraSlashIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { recentFilter, tokenFromScan } from "@/lib/checkinScan";
import { errorMessage } from "@/lib/feedbackFormat";
import { loadQrDecoder } from "@/lib/qrDecoder";
import Button from "@/components/ui/Button";
import Notice from "@/components/ui/Notice";
import RusheePhoto from "./RusheePhoto";
import { fullName, timeIn } from "./rushFormat";

const SCAN_EVERY_MS = 150;
const SHOW_MS = 1400;
const PROBLEM_MS = 2200;
const REPEAT_MS = 4000;
const NOT_FOUND = 404;

const BUZZ = { done: 80, already: [40, 60, 40], problem: [160, 80, 160] };

const TONES = {
  done: "bg-success text-paper",
  already: "bg-navy text-paper",
  problem: "bg-danger text-paper",
};

const ICONS = { done: CheckCircleIcon, already: ClockIcon, problem: ExclamationTriangleIcon };

const CAMERA = {
  starting: { icon: VideoCameraIcon, title: "Starting camera", body: "If your browser asks, tap Allow." },
  denied: {
    icon: VideoCameraSlashIcon,
    title: "Camera access is off",
    body: "Allow the camera for this site in your browser settings, then try again. On iPhone, tap aA in the address bar, then Website settings.",
    retry: true,
  },
  missing: { icon: VideoCameraSlashIcon, title: "No camera found", body: "This device has no camera the browser can use. Search by name instead." },
  busy: { icon: VideoCameraSlashIcon, title: "Camera unavailable", body: "Another app may be using the camera. Close it and try again.", retry: true },
  unsupported: { icon: VideoCameraSlashIcon, title: "Camera not supported", body: "This browser can't open the camera here. Search by name instead." },
  decoder: { icon: SignalSlashIcon, title: "Scanner didn't load", body: "Check your connection and try again.", retry: true },
};

const FOREIGN = { tone: "problem", title: "Not a check-in code", body: "Scan the QR on the rushee's rush page." };

const cameraProblem = (err) => {
  if (err?.name === "NotAllowedError" || err?.name === "SecurityError") return "denied";
  if (err?.name === "NotFoundError" || err?.name === "OverconstrainedError") return "missing";
  return "busy";
};

const problemFor = (err) => {
  if (!err.response) return { tone: "problem", title: "No connection", body: "Couldn't reach the server. Scan again when you have signal." };
  if (err.response.status === NOT_FOUND) {
    return { tone: "problem", title: "Unknown code", body: "This code isn't for this rush. Ask them to reopen their rush page, or search by name." };
  }
  return { tone: "problem", title: "Couldn't check in", body: errorMessage(err, "Scan again, or search by name.") };
};

const subscribeOnline = (notify) => {
  window.addEventListener("online", notify);
  window.addEventListener("offline", notify);
  return () => {
    window.removeEventListener("online", notify);
    window.removeEventListener("offline", notify);
  };
};

const useOnline = () => useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);

function useVisible() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  return visible;
}

function useCamera(videoRef, active, attempt) {
  const [status, setStatus] = useState("starting");

  useEffect(() => {
    if (!active) return undefined;
    const video = videoRef.current;
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("unsupported");
      return undefined;
    }
    let stream = null;
    let cancelled = false;
    setStatus("starting");
    navigator.mediaDevices
      .getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } })
      .then(async (media) => {
        if (cancelled) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = media;
        media.getVideoTracks()[0]?.addEventListener("ended", () => !cancelled && setStatus("busy"));
        video.srcObject = media;
        await video.play();
        if (!cancelled) setStatus("live");
      })
      .catch((err) => !cancelled && setStatus(cameraProblem(err)));
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    };
  }, [videoRef, active, attempt]);

  return active ? status : "paused";
}

function Viewfinder() {
  const corner = "absolute h-9 w-9 border-gold-bright";
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
      <div className="relative aspect-square w-[68%] rounded-[28px] shadow-[0_0_0_100vmax_rgba(0,31,58,0.38)]">
        <span className={`${corner} left-0 top-0 rounded-tl-[28px] border-l-4 border-t-4`} />
        <span className={`${corner} right-0 top-0 rounded-tr-[28px] border-r-4 border-t-4`} />
        <span className={`${corner} bottom-0 left-0 rounded-bl-[28px] border-b-4 border-l-4`} />
        <span className={`${corner} bottom-0 right-0 rounded-br-[28px] border-b-4 border-r-4`} />
      </div>
    </div>
  );
}

function CameraPanel({ status, onRetry, onSearch }) {
  const { icon: Icon, title, body, retry } = CAMERA[status];
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center px-8 text-center text-paper">
      <Icon className={`h-12 w-12 text-gold-light ${status === "starting" ? "animate-pulse" : ""}`} aria-hidden />
      <p className="mt-4 font-display text-lg uppercase tracking-[0.1em]">{title}</p>
      <p className="mt-2 max-w-xs text-sm leading-relaxed text-paper/80">{body}</p>
      {status !== "starting" && (
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {retry && <Button variant="gold" onClick={onRetry}>Try again</Button>}
          <Button variant="light" onClick={onSearch}>Search by name</Button>
        </div>
      )}
    </div>
  );
}

function Outcome({ season, outcome, onDismiss }) {
  const { tone, rushee, record } = outcome;
  const Icon = ICONS[tone];
  const at = record && timeIn(season, record.at);
  const title = tone === "done" ? "Checked in" : tone === "already" ? `Already checked in at ${at}` : outcome.title;
  const body = tone === "done" ? at : tone === "already" ? `By ${record.checkedInBy.name}` : outcome.body;
  return (
    <button
      type="button"
      onClick={onDismiss}
      className={`absolute inset-0 flex flex-col items-center justify-center px-6 text-center transition duration-150 starting:scale-95 starting:opacity-0 ${TONES[tone]}`}
    >
      {rushee ? (
        <RusheePhoto rushee={rushee} eager className="aspect-[4/5] w-32 rounded-[24px] text-4xl ring-4 ring-paper/80" />
      ) : (
        <Icon className="h-16 w-16" aria-hidden />
      )}
      {rushee && <span className="mt-4 font-display text-2xl uppercase leading-tight tracking-[0.08em]">{fullName(rushee)}</span>}
      <span className="mt-3 flex items-center gap-2 text-lg font-semibold leading-snug">
        {rushee && <Icon className="h-6 w-6 shrink-0" aria-hidden />}
        {title}
      </span>
      {body && <span className="mt-1 max-w-xs text-sm text-paper/85">{body}</span>}
      {outcome.notInvited && <span className="mt-3 max-w-xs rounded-2xl bg-gold px-4 py-2 text-sm font-semibold text-navy-deep">Not on the closed night invite list.</span>}
      <span className="sr-only">Tap to scan the next one.</span>
    </button>
  );
}

export default function DoorScanner({ season, open, onCheckedIn, onSearch }) {
  const video = useRef(null);
  const decoder = useRef(null);
  const busy = useRef(false);
  const hideTimer = useRef(null);
  const seen = useRef(null);
  const [attempt, setAttempt] = useState(0);
  const [decoderFailed, setDecoderFailed] = useState(false);
  const [working, setWorking] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const online = useOnline();
  const visible = useVisible();
  const camera = useCamera(video, visible, attempt);
  const status = decoderFailed ? "decoder" : camera;

  seen.current ||= recentFilter(REPEAT_MS);

  useEffect(() => {
    let alive = true;
    setDecoderFailed(false);
    loadQrDecoder()
      .then((d) => {
        if (alive) decoder.current = d;
      })
      .catch(() => alive && setDecoderFailed(true));
    return () => {
      alive = false;
    };
  }, [attempt]);

  useEffect(() => () => clearTimeout(hideTimer.current), []);

  const dismiss = useCallback(() => {
    clearTimeout(hideTimer.current);
    setOutcome(null);
    busy.current = false;
  }, []);

  const show = useCallback(
    (next) => {
      busy.current = true;
      setOutcome(next);
      navigator.vibrate?.(BUZZ[next.tone]);
      clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(dismiss, next.tone === "problem" ? PROBLEM_MS : SHOW_MS);
    },
    [dismiss]
  );

  const checkIn = useCallback(
    async (token) => {
      busy.current = true;
      setWorking(true);
      try {
        const { rushee, night, checkedIn, notInvited } = (await rushAPI.checkinToken(token)).data.data;
        if (checkedIn) return show({ tone: "already", rushee, record: checkedIn, notInvited });
        if (!night) return show({ tone: "problem", rushee, title: "Check-in is closed", body: "It opens 30 minutes before a night starts." });
        const result = (await rushAPI.checkIn({ rusheeId: rushee.id, method: "qr" })).data.data;
        show({ tone: result.alreadyCheckedIn ? "already" : "done", rushee: result.rushee, record: result.checkedIn, notInvited: result.notInvited });
        onCheckedIn?.();
      } catch (err) {
        if (!err.response) seen.current.forget(token);
        show(problemFor(err));
      } finally {
        setWorking(false);
      }
    },
    [show, onCheckedIn]
  );

  const scanned = useCallback(
    (text) => {
      const token = tokenFromScan(text);
      if (!seen.current.fresh(token || text)) return;
      if (token) checkIn(token);
      else show(FOREIGN);
    },
    [checkIn, show]
  );

  useEffect(() => {
    if (status !== "live") return undefined;
    let stopped = false;
    let timer = null;
    const tick = async () => {
      const el = video.current;
      if (!busy.current && decoder.current && el && el.readyState >= el.HAVE_CURRENT_DATA) {
        const text = await decoder.current.detect(el).catch(() => null);
        if (text && !stopped && !busy.current) scanned(text);
      }
      if (!stopped) timer = setTimeout(tick, SCAN_EVERY_MS);
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [status, scanned]);

  const retry = () => {
    dismiss();
    setAttempt((n) => n + 1);
  };

  return (
    <section className="space-y-3" aria-label="QR scanner">
      {!online && (
        <Notice tone="error" className="flex items-center gap-2">
          <SignalSlashIcon className="h-5 w-5 shrink-0" aria-hidden />
          You&apos;re offline. Scans won&apos;t go through until you reconnect.
        </Notice>
      )}
      <div className="relative mx-auto aspect-[4/5] max-h-[50svh] w-full max-w-md overflow-hidden rounded-[28px] bg-navy-deep shadow-sm">
        <video ref={video} playsInline muted autoPlay className={`h-full w-full object-cover ${status === "live" ? "" : "invisible"}`} />
        {status === "live" ? <Viewfinder /> : status !== "paused" && <CameraPanel status={status} onRetry={retry} onSearch={onSearch} />}
        {working && !outcome && (
          <p className="absolute inset-x-0 bottom-5 mx-auto w-fit rounded-full bg-paper/95 px-4 py-2 text-sm font-semibold text-navy shadow">Checking in...</p>
        )}
        <div role="status" aria-live="assertive" className="contents">
          {outcome && <Outcome season={season} outcome={outcome} onDismiss={dismiss} />}
        </div>
      </div>
      <p className="mx-auto max-w-md text-center text-sm text-muted">
        {open ? "Hold a rushee's QR inside the frame. Each scan checks them in on its own." : "Check-in is closed right now, so scans won't check anyone in."}
      </p>
    </section>
  );
}
