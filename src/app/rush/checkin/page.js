"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { MagnifyingGlassIcon, QrCodeIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import Hero from "@/components/feedback/Hero";
import DoorScanner from "@/components/rush/DoorScanner";
import LiveGate from "@/components/rush/LiveGate";
import RusheePhoto from "@/components/rush/RusheePhoto";
import { fullName, timeIn } from "@/components/rush/rushFormat";
import Button from "@/components/ui/Button";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const SEARCH_MIN = 2;
const DEBOUNCE_MS = 200;
const POLL_MS = 20 * 1000;
const MODES = [
  { id: "search", label: "Search", icon: MagnifyingGlassIcon },
  { id: "scan", label: "Scan", icon: QrCodeIcon },
];
const DOOR_ONLY = {
  title: "No check-in access",
  description: "Check-in is for brothers. Ask the rush chair if you think this is wrong.",
};

function Row({ season, rushee, record, onCheckIn, busy, open }) {
  const facts = [rushee.major, rushee.classYear].filter(Boolean).join(" · ");
  return (
    <li className="flex items-center gap-3 rounded-[24px] border border-line bg-paper p-2.5 pr-3">
      <RusheePhoto rushee={rushee} className="h-16 w-14 rounded-2xl text-sm" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-ink">{fullName(rushee)}</p>
        {rushee.notInvited && <p className="truncate text-xs font-semibold text-gold-deep">Not on the closed night invite list</p>}
        <p className="truncate text-sm text-muted">{facts || " "}</p>
      </div>
      {record ? (
        <span className="flex shrink-0 items-center gap-1 text-sm text-success">
          <CheckCircleIcon className="h-5 w-5" aria-hidden />
          {timeIn(season, record.at)}
        </span>
      ) : (
        onCheckIn && (
          <Button className="min-h-12 shrink-0 px-5" onClick={() => onCheckIn(rushee)} disabled={busy || !open}>
            Check in
          </Button>
        )
      )}
    </li>
  );
}

function ModeSwitch({ mode, onChange }) {
  return (
    <div role="tablist" aria-label="Check-in mode" className="grid grid-cols-2 gap-1 rounded-full border border-line bg-paper p-1">
      {MODES.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={mode === id}
          onClick={() => onChange(id)}
          className={`flex min-h-11 items-center justify-center gap-2 rounded-full font-display text-sm uppercase tracking-[0.12em] transition-colors ${
            mode === id ? "bg-navy text-paper" : "text-navy active:bg-mist"
          }`}
        >
          <Icon className="h-5 w-5" aria-hidden />
          {label}
        </button>
      ))}
    </div>
  );
}

function Door({ live }) {
  const { season } = live;
  const router = useRouter();
  const pathname = usePathname();
  const mode = useSearchParams().get("mode") === "scan" ? "scan" : "search";
  const switched = useRef(false);
  const input = useRef(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState(null);
  const [tonight, setTonight] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const term = query.trim();
  const night = tonight?.night || null;

  const refreshTonight = useCallback(() => {
    rushAPI
      .checkinTonight()
      .then(({ data }) => setTonight(data.data))
      .catch((err) => setError(errorMessage(err, "Couldn't load tonight's check-ins.")));
  }, []);

  useEffect(() => {
    refreshTonight();
    const timer = setInterval(() => document.visibilityState === "visible" && refreshTonight(), POLL_MS);
    return () => clearInterval(timer);
  }, [refreshTonight]);

  useEffect(() => {
    if (term.length < SEARCH_MIN) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      rushAPI
        .checkinSearch(term, { signal: controller.signal })
        .then(({ data }) => setResults({ term, list: data.data.results }))
        .catch((err) => err.name !== "CanceledError" && setError(errorMessage(err, "Search failed.")));
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term]);

  useEffect(() => {
    if (mode === "search" && switched.current) input.current?.focus();
  }, [mode]);

  const setMode = useCallback(
    (next) => {
      switched.current = true;
      router.replace(next === "scan" ? `${pathname}?mode=scan` : pathname, { scroll: false });
    },
    [router, pathname]
  );
  const showSearch = useCallback(() => setMode("search"), [setMode]);

  const checkIn = async (rushee) => {
    setBusyId(rushee.id);
    setError("");
    setNotice("");
    try {
      const { data } = await rushAPI.checkIn({ rusheeId: rushee.id, method: "search" });
      setNotice(`${fullName(rushee)} ${data.data.alreadyCheckedIn ? "was already checked in" : "is checked in"}.${data.data.notInvited ? " They're not on the closed night invite list." : ""}`);
      setQuery("");
      setResults(null);
      refreshTonight();
      input.current?.focus();
    } catch (err) {
      setError(errorMessage(err, "Couldn't check them in."));
    } finally {
      setBusyId(null);
    }
  };

  const searching = mode === "search" && term.length >= SEARCH_MIN;
  const shown = searching && results?.term === term ? results.list : null;
  const description = night ? `${night.name} · ${tonight.count} checked in` : tonight ? "Check-in is closed right now." : null;

  return (
    <>
      <Hero eyebrow={`Door · ${season.name}`} title="Check-in" description={description} width="max-w-2xl">
        <Button href="/rush" size="sm" variant="light">Roster</Button>
      </Hero>
      <div className="sticky top-header z-30 border-b border-line bg-mist/95 backdrop-blur">
        <div className="mx-auto max-w-2xl space-y-3 px-4 py-3 sm:px-8">
          <ModeSwitch mode={mode} onChange={setMode} />
          {mode === "search" && (
            <div className="relative">
              <MagnifyingGlassIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden />
              <label htmlFor="door-search" className="sr-only">Find a rushee</label>
              <input
                ref={input}
                id="door-search"
                type="search"
                autoComplete="off"
                enterKeyHint="search"
                placeholder="Type a name"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-14 w-full appearance-none rounded-full border border-line bg-paper pl-12 pr-12 text-lg text-ink placeholder:text-muted/80 focus:border-navy focus:outline-none focus:ring-2 focus:ring-gold-bright/30 [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button type="button" onClick={() => setQuery("")} className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-muted active:bg-mist" aria-label="Clear search">
                  <XMarkIcon className="h-5 w-5" aria-hidden />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="mx-auto w-full max-w-2xl flex-1 space-y-4 px-4 py-4 sm:px-8">
        <Notice tone="success">{notice}</Notice>
        <Notice tone="error">{error}</Notice>
        {mode === "scan" && <DoorScanner season={season} open={!tonight || Boolean(night)} onCheckedIn={refreshTonight} onSearch={showSearch} />}
        {mode === "search" && tonight && !night && <Notice>Check-in opens 30 minutes before a night starts. You can still look people up.</Notice>}
        {searching ? (
          <section className="space-y-2.5">
            {shown?.length === 0 && <p className="py-8 text-center text-sm text-muted">No rushee matches &ldquo;{term}&rdquo;. Walk-ins can register on their phone from the door poster.</p>}
            <ul className="space-y-2.5">
              {(shown || []).map((r) => (
                <Row key={r.id} season={season} rushee={r} record={r.checkedIn} onCheckIn={checkIn} busy={busyId === r.id} open={Boolean(night)} />
              ))}
            </ul>
          </section>
        ) : (
          <section className="space-y-2.5">
            <h2 className="font-display text-xs uppercase tracking-[0.18em] text-muted">Recent check-ins</h2>
            {!tonight && !error && <Spinner />}
            {tonight?.recent.length > 0 && (
              <ul className="space-y-2.5">
                {tonight.recent.map(({ rushee, checkedIn }) => (
                  <Row key={rushee.id} season={season} rushee={rushee} record={checkedIn} />
                ))}
              </ul>
            )}
            {tonight?.recent.length === 0 && (
              <p className="py-6 text-sm text-muted">Nobody yet. Tap Scan to check rushees in with the camera, or type a name.</p>
            )}
          </section>
        )}
      </div>
    </>
  );
}

export default function DoorPage() {
  return (
    <ProtectedRoute role="brother">
      <LiveGate permission="rush.checkin" denied={DOOR_ONLY}>
        {(live) => (
          <Suspense fallback={<Spinner className="flex-1" />}>
            <Door live={live} />
          </Suspense>
        )}
      </LiveGate>
    </ProtectedRoute>
  );
}
