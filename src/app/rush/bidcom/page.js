"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AdjustmentsHorizontalIcon, CheckCircleIcon, FlagIcon, MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import Hero from "@/components/feedback/Hero";
import BlindPhoto from "@/components/rush/BlindPhoto";
import QuickVoteDock from "@/components/rush/QuickVoteDock";
import TonightBanner from "@/components/rush/TonightBanner";
import useBidcomRoom, { discussedFor } from "@/components/rush/useBidcomRoom";
import { timeIn } from "@/components/rush/rushFormat";
import LiveGate from "@/components/rush/LiveGate";
import { ratingColor, ratingInk } from "@/components/rush/ratingScale";
import { missingFor } from "@/components/rush/pisText";
import { REVIEW_STATUS, columnLabel, displayName, facts } from "@/components/rush/bidcomText";
import usePoll from "@/components/rush/usePoll";
import useShowNames from "@/components/rush/useShowNames";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import { PillSelect } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const REFRESH_MS = 30 * 1000;
const BIDCOM_ONLY = { title: "Bid committee only", description: "This workspace is for this season's bid committee and admins." };
const STATUS_FILTERS = [{ key: "", label: "Any notes" }, ...Object.entries(REVIEW_STATUS).map(([key, s]) => ({ key, label: s.label }))];
const ORDERS = [
  { key: "g1", label: "Top down (Bid Comm 1)" },
  { key: "g2", label: "Bottom up (Bid Comm 2)" },
  { key: "code", label: "By code" },
];
const SORTERS = {
  g1: (a, b) => a.boardIndex - b.boardIndex,
  g2: (a, b) => b.boardIndex - a.boardIndex,
  code: () => 0,
};

const matches = (row, query) => {
  const q = query.trim().toLowerCase().replace(/^r-?/, "");
  if (!q) return true;
  const code = row.code.toLowerCase().slice(2);
  const name = displayName(row).toLowerCase();
  return code.startsWith(q) || code === q.padStart(2, "0") || (name !== row.code.toLowerCase() && name.includes(q));
};

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

const overall = (averages) => {
  const values = Object.values(averages).filter((v) => typeof v === "number");
  return values.length ? Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 10) / 10 : null;
};

function Row({ season, row, stage, columns, revealed, discussed, position }) {
  const named = displayName(row) !== row.code;
  const score = overall(row.averages);
  const missing = missingFor({ ...row.eligible, pis: stage === "open" || row.eligible.pis });
  const comments = Object.values(row.counts).reduce((sum, n) => sum + n, 0);
  const detail = [plural(comments, "comment"), row.status === "inProgress" && "notes started", facts(row)].filter(Boolean).join(" · ");
  return (
    <li>
      <Link href={`/rush/bidcom/${row.code}`} className={`flex h-full items-center gap-3 rounded-[22px] border p-3 transition-colors hover:border-navy/40 active:bg-mist ${discussed ? "border-line/70 bg-mist/70" : "border-line bg-paper"}`}>
        {position && <span className="w-5 shrink-0 text-right text-xs tabular-nums text-muted">{position}</span>}
        <BlindPhoto rushee={row} revealed={revealed} className="h-14 w-12 rounded-2xl text-sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg leading-tight tracking-[0.08em] text-navy">
            {row.code}
            {named && <span className="ml-2 font-sans text-sm font-semibold tracking-normal text-ink">{displayName(row)}</span>}
          </p>
          <p className="truncate text-xs text-muted">{detail}</p>
          {(discussed || row.openFlags > 0 || missing.length > 0) && (
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
              {discussed && (
                <span className="inline-flex items-center gap-1 text-success">
                  <CheckCircleIcon className="h-3.5 w-3.5" aria-hidden />
                  {discussed.groupLabel}, {timeIn(season, discussed.at)}
                </span>
              )}
              {row.openFlags > 0 && (
                <span className="inline-flex items-center gap-1 text-gold-deep">
                  <FlagIcon className="h-3.5 w-3.5" aria-hidden />
                  {row.openFlags} flagged
                </span>
              )}
              {missing.length > 0 && <span className="text-danger">Ineligible: {missing.join(", ")}</span>}
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span className="rounded-full bg-navy px-2.5 py-0.5 text-xs text-paper">{columnLabel(columns, row.column)}</span>
          {score !== null && (
            <span
              title="Average rating"
              className="flex h-6 min-w-9 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums"
              style={{ background: ratingColor(season.rubric, score), color: ratingInk(season.rubric, score) }}
            >
              <span className="sr-only">Average rating </span>
              {score.toFixed(1)}
            </span>
          )}
        </div>
      </Link>
    </li>
  );
}

function Workspace({ live }) {
  const { season } = live;
  const [state, setState] = useState({ data: null, error: "" });
  const [canReveal, setCanReveal] = useState(false);
  const [showNames, toggleNames] = useShowNames(canReveal);
  const [query, setQuery] = useState("");
  const [column, setColumn] = useState("");
  const [status, setStatus] = useState("");
  const [picked, setPicked] = useState(null);
  const [filtering, setFiltering] = useState(false);
  const { room, apply } = useBidcomRoom();
  const order = picked || (room?.myGroup ? `g${room.myGroup}` : "code");

  const load = useCallback(() => {
    rushAPI
      .bidcomRushees(showNames)
      .then(({ data }) => {
        setCanReveal(data.data.canReveal);
        setState({ data: data.data, error: "" });
      })
      .catch((err) => setState((current) => ({ ...current, error: errorMessage(err, "Couldn't load the bid committee list.") })));
  }, [showNames]);

  useEffect(() => {
    load();
  }, [load]);
  usePoll(load, REFRESH_MS);

  const { data, error } = state;
  const active = [picked, column, status].filter(Boolean).length;
  const shown = useMemo(
    () => (data?.rushees || []).filter((r) => (!column || r.column === column) && (!status || r.status === status) && matches(r, query)).sort(SORTERS[order]),
    [data, column, status, query, order]
  );
  const released = data?.nights.filter((n) => n.released).map((n) => n.name) || [];
  const description = data ? `${data.rushees.length} rushees · ${released.length ? `${released.join(", ")} released` : "no nights released yet"}` : null;

  let body;
  if (!data) body = error ? null : <Spinner />;
  else if (!data.rushees.length) body = <EmptyState title="No rushees yet" description="Rushees show up here once they register." />;
  else if (!shown.length) body = <p className="py-12 text-center text-sm text-muted">No rushees match these filters.</p>;
  else {
    body = (
      <ul className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        {shown.map((row, index) => (
          <Row
            key={row.code}
            season={season}
            row={row}
            stage={data.stage?.key}
            columns={data.columns}
            revealed={data.revealed}
            discussed={room ? discussedFor(room, row.code) : row.discussed}
            position={order === "code" ? null : index + 1}
          />
        ))}
      </ul>
    );
  }

  return (
    <>
      <Hero eyebrow={`Bid committee · ${season.name}`} title="Rushees" description={description} width="max-w-6xl">
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button href="/rush/bidcom/invites" size="sm" variant="light">Invites</Button>
          <Button href="/rush/bidcom/rooms" size="sm" variant="light">Rooms</Button>
          {canReveal && (
            <Button size="sm" variant={showNames ? "gold" : "light"} onClick={toggleNames} aria-pressed={showNames}>
              {showNames ? "Hide names" : "Show names"}
            </Button>
          )}
        </div>
      </Hero>
      <div className="sticky top-header z-30 border-b border-line bg-mist/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-3 sm:px-8">
          <div className="relative min-w-0 flex-1 basis-56">
            <MagnifyingGlassIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden />
            <label htmlFor="bidcom-search" className="sr-only">Find a rushee</label>
            <input
              id="bidcom-search"
              type="search"
              autoComplete="off"
              placeholder={showNames ? "Code or name" : "Code, like 07"}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-11 w-full appearance-none rounded-full border border-line bg-paper pl-11 pr-4 text-base text-ink placeholder:text-muted/80 focus:border-navy focus:outline-none focus:ring-2 focus:ring-gold-bright/30 sm:text-sm"
            />
          </div>
          <button
            type="button"
            aria-expanded={filtering}
            aria-controls="bidcom-filters"
            onClick={() => setFiltering((on) => !on)}
            className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm ${filtering || active ? "border-navy bg-navy text-paper" : "border-line bg-paper text-ink-soft hover:border-navy/40"}`}
          >
            <AdjustmentsHorizontalIcon className="h-4 w-4" aria-hidden />
            Filter{active ? ` · ${active}` : ""}
          </button>
          {filtering && (
            <div id="bidcom-filters" className="flex w-full flex-wrap items-center gap-2">
              <label htmlFor="bidcom-order" className="sr-only">Order</label>
              <PillSelect id="bidcom-order" value={order} onChange={(e) => setPicked(e.target.value)}>
                {ORDERS.map((o) => (
                  <option key={o.key} value={o.key}>{o.label}</option>
                ))}
              </PillSelect>
              <label htmlFor="bidcom-column" className="sr-only">Cloud</label>
              <PillSelect id="bidcom-column" value={column} onChange={(e) => setColumn(e.target.value)}>
                <option value="">All clouds</option>
                {(data?.columns || []).map((c) => (
                  <option key={c.key} value={c.key}>{c.label}</option>
                ))}
              </PillSelect>
              <label htmlFor="bidcom-status" className="sr-only">Notes</label>
              <PillSelect id="bidcom-status" value={status} onChange={(e) => setStatus(e.target.value)}>
                {STATUS_FILTERS.map((f) => (
                  <option key={f.key || "all"} value={f.key}>{f.label}</option>
                ))}
              </PillSelect>
              {active > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPicked(null);
                    setColumn("");
                    setStatus("");
                  }}
                  className="hit min-h-10 px-2 text-sm text-ink-soft underline underline-offset-4"
                >
                  Clear
                </button>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="mx-auto w-full max-w-6xl flex-1 space-y-4 px-4 py-4 sm:px-8 sm:py-6">
        <TonightBanner room={room} />
        <Notice tone="error">{error}</Notice>
        {body}
      </div>
      <QuickVoteDock room={room} onRoom={apply} columns={data?.columns} />
    </>
  );
}

export default function BidcomPage() {
  return (
    <ProtectedRoute role="brother">
      <LiveGate permission="rush.bidcom" denied={BIDCOM_ONLY}>{(live) => <Workspace live={live} />}</LiveGate>
    </ProtectedRoute>
  );
}
