"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CheckCircleIcon, ExclamationCircleIcon } from "@heroicons/react/24/outline";
import { eventsAPI } from "@/lib/api";
import { useAuth } from "@/lib/AuthContext";
import { errorMessage } from "@/lib/feedbackFormat";
import { formatPoints } from "@/components/points/pointsText";
import Button from "@/components/ui/Button";
import Spinner from "@/components/ui/Spinner";

const PASS_KEY = "event-checkin-pass";
const PASS_MAX_AGE_MS = 9 * 60 * 1000;

const readStored = (eventId) => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(PASS_KEY) || "null");
    return saved?.eventId === eventId && Date.now() - saved.savedAt < PASS_MAX_AGE_MS ? saved : null;
  } catch {
    return null;
  }
};

const store = (value) => {
  try {
    if (value) sessionStorage.setItem(PASS_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(PASS_KEY);
  } catch {}
};

function Result({ tone, title, children }) {
  const Icon = tone === "success" ? CheckCircleIcon : ExclamationCircleIcon;
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center px-6 pb-12 pt-16 text-center">
      <Icon className={`h-20 w-20 ${tone === "success" ? "text-success" : "text-gold-deep"}`} aria-hidden strokeWidth={1.4} />
      <h1 className="mt-5 font-display text-2xl uppercase leading-tight tracking-[0.08em] text-navy">{title}</h1>
      <div className="mt-3 text-ink-soft">{children}</div>
    </div>
  );
}

function CheckIn() {
  const params = useSearchParams();
  const router = useRouter();
  const { user, isLoading } = useAuth();
  const eventId = params.get("e") || "";
  const token = params.get("t") || "";
  const [state, setState] = useState({ status: "working" });
  const started = useRef(false);

  useEffect(() => {
    if (isLoading || started.current) return;
    started.current = true;

    const run = async () => {
      let saved = readStored(eventId);
      if (!saved) {
        if (!eventId && params.get("done")) return setState({ status: "seen" });
        if (!eventId || !token) return setState({ status: "error", message: "This link is missing its code. Scan the code on the screen again." });
        const { data } = await eventsAPI.pass(eventId, token);
        saved = { eventId, pass: data.data.pass, name: data.data.event.name, savedAt: Date.now() };
      }
      if (!user) {
        store(saved);
        const back = `/events/checkin?e=${encodeURIComponent(eventId)}&t=${encodeURIComponent(token)}`;
        return router.replace(`/auth/login?from=${encodeURIComponent(back)}`);
      }
      const { data } = await eventsAPI.checkIn(eventId, saved.pass);
      store(null);
      setState({ status: "done", ...data.data });
      router.replace("/events/checkin?done=1", { scroll: false });
    };

    run().catch((err) => {
      store(null);
      setState({ status: "error", message: errorMessage(err, "Couldn't check you in. Try scanning again.") });
    });
  }, [isLoading, user, eventId, token, router, params]);

  if (state.status === "done") {
    return (
      <Result tone="success" title={state.alreadyCheckedIn ? "Already checked in" : "Checked in"}>
        <p className="text-lg text-ink">{state.event.name}</p>
        {state.event.points > 0 && <p className="mt-1 text-sm text-muted">{formatPoints(state.event.points)} points, counted automatically.</p>}
        <div className="mt-8 flex flex-wrap justify-center gap-2">
          <Button href={`/events/${state.event.id}`} variant="outline" size="sm">Event details</Button>
          <Button href="/points" size="sm">My points</Button>
        </div>
      </Result>
    );
  }

  if (state.status === "seen") {
    return (
      <Result tone="success" title="All set">
        <p>Your check-in was saved.</p>
        <div className="mt-8">
          <Button href="/events" variant="outline" size="sm">Events</Button>
        </div>
      </Result>
    );
  }

  if (state.status === "error") {
    return (
      <Result tone="error" title="Not checked in">
        <p>{state.message}</p>
        <div className="mt-8">
          <Button href="/events" variant="outline" size="sm">Events</Button>
        </div>
      </Result>
    );
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2 py-16">
      <Spinner className="py-0" />
      <p className="text-sm text-muted">Checking you in…</p>
    </div>
  );
}

export default function CheckInPage() {
  return (
    <Suspense fallback={<Spinner className="flex-1" />}>
      <CheckIn />
    </Suspense>
  );
}
