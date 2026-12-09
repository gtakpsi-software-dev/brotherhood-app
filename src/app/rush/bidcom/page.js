"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircleIcon, FlagIcon, MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import Hero from "@/components/feedback/Hero";
import BlindPhoto from "@/components/rush/BlindPhoto";
import CriteriaCard from "@/components/rush/CriteriaCard";
import QuickVoteDock from "@/components/rush/QuickVoteDock";
import TonightBanner from "@/components/rush/TonightBanner";
import useBidcomRoom, { discussedFor } from "@/components/rush/useBidcomRoom";
import { timeIn } from "@/components/rush/rushFormat";
import LiveGate from "@/components/rush/LiveGate";
import RatingChips from "@/components/rush/RatingChips";
import { REVIEW_STATUS, columnLabel, displayName, facts } from "@/components/rush/bidcomText";
import IneligibleChip from "@/components/rush/IneligibleChip";
import usePoll from "@/components/rush/usePoll";
import useShowNames from "@/components/rush/useShowNames";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import { PillSelect } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const REFRESH_MS = 30 * 1000;
const BIDCOM_ONLY = { title: "Bid committee only", description: "This workspace is for this season's bid committee and admins." };
const STATUS_FILTERS = [{ key: "", label: "All" }, ...Object.entries(REVIEW_STATUS).map(([key, s]) => ({ key, label: s.label }))];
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

function Row({ season, row, nights, columns, rubric, revealed, discussed, position }) {
  const status = REVIEW_STATUS[row.status] || REVIEW_STATUS.none;
  const named = displayName(row) !== row.code;
  const visibleNights = nights.filter((n) => n.visible);
  return (
    <li>
      <Link href={`/rush/bidcom/${row.code}`} className={`flex gap-3 rounded-[24px] border p-3 transition-colors hover:border-navy/40 active:bg-mist sm:p-4 ${discussed ? "border-line/70 bg-mist/70" : "border-line bg-paper"}`}>
        {position && <span className="w-6 shrink-0 pt-1 text-right text-xs tabular-nums text-muted">{position}</span>}
        <BlindPhoto rushee={row} revealed={revealed} className="h-16 w-14 rounded-2xl text-base" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="font-display text-lg leading-tight tracking-[0.08em] text-navy">
                {row.code}
                {named && <span className="ml-2 font-sans text-sm font-semibold tracking-normal text-ink">{displayName(row)}</span>}
              </p>
              {facts(row) && <p className="truncate text-xs text-muted">{facts(row)}</p>}
            </div>
            <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs ${status.className}`}>{status.label}</span>
          </div>
          {discussed && (
            <p className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success/10 px-2.5 py-0.5 text-xs text-success">
              <CheckCircleIcon className="h-3.5 w-3.5" aria-hidden />
              Discussed tonight · {discussed.groupLabel} · {timeIn(season, discussed.at)}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="rounded-full bg-navy px-2.5 py-0.5 text-paper">{columnLabel(columns, row.column)}</span>
            {visibleNights.map((n) => (
              <span key={n.id} className="rounded-full border border-line px-2.5 py-0.5 text-ink-soft">
                {n.name} · {row.counts[n.id] || 0}
              </span>
            ))}
            {row.openFlags > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-gold/50 bg-gold-soft px-2.5 py-0.5 text-gold-deep">
                <FlagIcon className="h-3.5 w-3.5" aria-hidden />
                {row.openFlags} open
              </span>
            )}
            <IneligibleChip eligible={row.eligible} />
          </div>
          {Object.values(row.averages).some((v) => v !== null) && <RatingChips rubric={rubric} ratings={row.averages} />}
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
      <ul className="grid gap-2.5 lg:grid-cols-2">
        {shown.map((row, index) => (
          <Row
            key={row.code}
            season={season}
            row={row}
            nights={data.nights}
            columns={data.columns}
            rubric={season.rubric}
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
          <label htmlFor="bidcom-order" className="sr-only">Order</label>
          <PillSelect id="bidcom-order" value={order} onChange={(e) => setPicked(e.target.value)}>
            {ORDERS.map((o) => (
              <option key={o.key} value={o.key}>{o.label}</option>
            ))}
          </PillSelect>
          <label htmlFor="bidcom-column" className="sr-only">Board column</label>
          <PillSelect id="bidcom-column" value={column} onChange={(e) => setColumn(e.target.value)}>
            <option value="">All columns</option>
            {(data?.columns || []).map((c) => (
              <option key={c.key} value={c.key}>{c.label}</option>
            ))}
          </PillSelect>
          <div role="tablist" aria-label={`${data?.stage?.label || "Stage"} notes`} className="no-scrollbar scroll-fade-x flex min-w-0 flex-1 gap-1.5 overflow-x-auto sm:flex-none">
            {STATUS_FILTERS.map((f) => (
              <button
                key={f.key || "all"}
                type="button"
                role="tab"
                aria-selected={status === f.key}
                onClick={() => setStatus(f.key)}
                className={`min-h-10 shrink-0 rounded-full border px-3.5 text-sm ${status === f.key ? "border-navy bg-navy text-paper" : "border-line bg-paper text-ink-soft"}`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="mx-auto w-full max-w-6xl flex-1 space-y-4 px-4 py-4 sm:px-8 sm:py-6">
        <TonightBanner room={room} />
        {data && <CriteriaCard seasonId={season.id} criteria={data.criteria} canEdit={data.canEditCriteria} />}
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
