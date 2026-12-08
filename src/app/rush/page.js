"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckIcon, MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import Hero from "@/components/feedback/Hero";
import FlagBanner from "@/components/rush/FlagBanner";
import LiveGate from "@/components/rush/LiveGate";
import RusheePhoto from "@/components/rush/RusheePhoto";
import { cachedRoster, loadRoster } from "@/components/rush/rushStore";
import { matchesName, timeIn } from "@/components/rush/rushFormat";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

function RusheeTile({ rushee, commented }) {
  return (
    <Link href={`/rush/${rushee.id}`} className="group block min-w-0 rounded-[22px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-bright">
      <div className="relative">
        <RusheePhoto rushee={rushee} className="aspect-[4/5] w-full rounded-[20px] text-2xl transition-transform group-active:scale-[0.97]" />
        {rushee.rushNumber && (
          <span className="absolute left-1.5 top-1.5 rounded-full bg-navy-deep/75 px-2 py-0.5 text-[0.7rem] font-semibold leading-tight text-paper backdrop-blur-sm">
            {rushee.rushNumber}
          </span>
        )}
        {commented && (
          <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-gold text-navy-deep shadow-sm" title="You commented tonight">
            <CheckIcon className="h-4 w-4" strokeWidth={2.5} aria-hidden />
            <span className="sr-only">Commented tonight</span>
          </span>
        )}
      </div>
      <p className="mt-1.5 truncate px-0.5 text-sm font-semibold leading-tight text-ink">{rushee.firstName}</p>
      <p className="truncate px-0.5 text-sm leading-tight text-ink-soft">{rushee.lastName}</p>
    </Link>
  );
}

function SearchBox({ value, onChange }) {
  return (
    <div className="relative">
      <MagnifyingGlassIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden />
      <label htmlFor="rush-search" className="sr-only">Search rushees</label>
      <input
        id="rush-search"
        type="search"
        inputMode="search"
        autoComplete="off"
        enterKeyHint="search"
        placeholder="Search by name or number"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-12 w-full appearance-none rounded-full border border-line bg-paper pl-11 pr-11 text-base text-ink placeholder:text-muted/80 focus:border-navy focus:outline-none focus:ring-2 focus:ring-gold-bright/30 [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button type="button" onClick={() => onChange("")} className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-muted active:bg-mist" aria-label="Clear search">
          <XMarkIcon className="h-5 w-5" aria-hidden />
        </button>
      )}
    </div>
  );
}

function Toggle({ value, onChange, options }) {
  return (
    <div role="tablist" className="grid grid-cols-2 gap-1 rounded-full border border-line bg-paper p-1">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="tab"
          aria-selected={value === o.key}
          onClick={() => onChange(o.key)}
          className={`min-h-10 rounded-full px-3 text-sm transition-colors ${value === o.key ? "bg-navy text-paper" : "text-ink-soft active:bg-mist"}`}
        >
          {o.label} <span className={value === o.key ? "text-paper/75" : "text-muted"}>{o.count}</span>
        </button>
      ))}
    </div>
  );
}

function Roster({ live }) {
  const { season, tonight, commentNight } = live;
  const [rows, setRows] = useState(() => cachedRoster(season.id));
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(null);

  const refresh = useCallback(() => {
    loadRoster(season.id)
      .then((next) => {
        setRows(next);
        setError("");
      })
      .catch((err) => setError(errorMessage(err, "Couldn't load rushees.")));
  }, [season.id]);

  useEffect(() => {
    refresh();
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  const here = useMemo(() => (rows && tonight ? rows.filter((r) => r.attendedNights.includes(tonight.id)) : []), [rows, tonight]);
  const tab = picked || (tonight && here.length ? "tonight" : "everyone");
  const shown = useMemo(() => (tab === "tonight" ? here : rows || []).filter((r) => matchesName(r, query)), [tab, here, rows, query]);

  if (!rows) return error ? <Notice tone="error">{error}</Notice> : <Spinner />;

  let body;
  if (!rows.length) body = <EmptyState title="No rushees yet" description="Rushees show up here as they register on the rush site." />;
  else if (!shown.length && query) body = <p className="py-12 text-center text-sm text-muted">No one matches &ldquo;{query}&rdquo;.</p>;
  else if (!shown.length) {
    body = (
      <EmptyState
        title="No one checked in yet"
        description={`Rushees appear here once they're checked in for ${tonight.name}.`}
        action={<Button variant="outline" onClick={() => setPicked("everyone")}>See everyone</Button>}
      />
    );
  } else {
    body = (
      <ul className="grid grid-cols-2 gap-x-3 gap-y-4 min-[360px]:grid-cols-3 sm:grid-cols-4 sm:gap-x-4 lg:grid-cols-6">
        {shown.map((r) => (
          <li key={r.id} className="min-w-0">
            <RusheeTile rushee={r} commented={Boolean(commentNight && r.myCommentNights.includes(commentNight.id))} />
          </li>
        ))}
      </ul>
    );
  }

  return (
    <>
      <div className="sticky top-header z-30 border-b border-line bg-mist/95 backdrop-blur">
        <div className="mx-auto max-w-5xl space-y-2.5 px-4 py-3 sm:px-8">
          <SearchBox value={query} onChange={setQuery} />
          {tonight && (
            <Toggle
              value={tab}
              onChange={setPicked}
              options={[
                { key: "tonight", label: "Tonight", count: here.length },
                { key: "everyone", label: "Everyone", count: rows.length },
              ]}
            />
          )}
        </div>
      </div>
      <div className="mx-auto w-full max-w-5xl flex-1 px-4 py-4 sm:px-8 sm:py-6">
        <Notice tone="error" className="mb-4">{error}</Notice>
        {body}
      </div>
    </>
  );
}

const heroLink = "px-3.5! tracking-[0.08em]!";

function RushHome({ live }) {
  const { season, tonight, commentNight, can, canManage } = live;
  const status = commentNight
    ? `Comments for ${commentNight.name} close at ${timeIn(season, commentNight.commentClosesAt)}.`
    : "Comments are closed right now.";

  return (
    <>
      <Hero eyebrow={`Rush · ${season.name}`} title={tonight ? tonight.name : "Rushees"} description={status} width="max-w-5xl">
        <div className="flex w-full flex-wrap gap-2">
          <Button href="/rush/me" size="sm" variant="light" className={heroLink}>My comments</Button>
          <Button href="/rush/pis" size="sm" variant="light" className={heroLink}>PIS</Button>
          {can("rush.checkin") && <Button href="/rush/checkin" size="sm" variant="light" className={heroLink}>Check-in</Button>}
          {can("rush.bidcom") && <Button href="/rush/bidcom" size="sm" variant="light" className={heroLink}>Bid committee</Button>}
          {can("rush.sorting.view") && <Button href="/rush/sorting" size="sm" variant="light" className={heroLink}>Sorting</Button>}
          <Button href="/rush/vote" size="sm" variant="light" className={heroLink}>Vote</Button>
          {can("rush.vote.run") && <Button href="/rush/vote/run" size="sm" variant="light" className={heroLink}>Run vote</Button>}
          {(canManage || ["rush.pis.manage", "rush.pii", "rush.release", "rush.bidcom.manage"].some(can)) && <Button href="/rush/admin" size="sm" variant="light" className={heroLink}>Admin</Button>}
        </div>
      </Hero>
      {can("rush.comment") && (
        <div className="mx-auto w-full max-w-5xl px-4 pt-4 sm:px-8">
          <FlagBanner season={season} />
        </div>
      )}
      <Roster live={live} />
    </>
  );
}

export default function RushPage() {
  return (
    <ProtectedRoute role="brother">
      <LiveGate>{(live) => <RushHome live={live} />}</LiveGate>
    </ProtectedRoute>
  );
}
