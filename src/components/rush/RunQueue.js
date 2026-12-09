"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDownIcon, MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import RusheePhoto from "./RusheePhoto";
import { factsLine } from "./voteText";

const VOTED = "VOTED_ON";
const FLASH_MS = 2400;

function QueueCard({ card, onFloor, current, done, disabled, highlight, onPick }) {
  return (
    <button
      id={`queue-${card.id}`}
      type="button"
      onClick={() => onPick(card)}
      disabled={disabled}
      aria-pressed={onFloor}
      className={`flex w-full scroll-mt-28 items-center gap-3 rounded-[18px] border p-2.5 text-left transition disabled:cursor-not-allowed ${
        onFloor ? "border-navy bg-navy text-paper" : current ? "border-gold bg-gold-soft" : "border-line bg-paper hover:border-navy/40"
      } ${done && !onFloor ? "opacity-55" : ""} ${highlight ? "ring-4 ring-gold-bright ring-offset-2 ring-offset-mist" : ""}`}
    >
      <RusheePhoto rushee={card} className="h-12 w-10 rounded-xl text-xs" />
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-base font-semibold leading-tight ${onFloor ? "text-paper" : "text-ink"}`}>
          {card.firstName} {card.lastName}
        </span>
        <span className={`block truncate text-sm ${onFloor ? "text-paper/75" : "text-muted"}`}>{[card.code, factsLine(card)].filter(Boolean).join(" · ")}</span>
      </span>
      {onFloor && <span className="shrink-0 rounded-full bg-gold px-2 py-0.5 text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-navy-deep">Floor</span>}
      {done && !onFloor && <span className="shrink-0 text-xs text-muted">Passed</span>}
    </button>
  );
}

function Section({ title, count, open, pinned, onToggle, children }) {
  const id = `queue-section-${title.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <section className="rounded-[22px] border border-line bg-paper/60">
      <h2>
        <button
          type="button"
          onClick={onToggle}
          disabled={pinned}
          aria-expanded={open}
          aria-controls={id}
          className="flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left disabled:cursor-default"
        >
          <span className="font-display text-sm uppercase tracking-[0.16em] text-ink">
            {title} <span className="ml-1 font-sans text-xs tracking-normal text-muted">{count}</span>
          </span>
          {pinned ? (
            <span className="text-xs text-muted">Now</span>
          ) : (
            <ChevronDownIcon className={`h-4 w-4 text-muted transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
          )}
        </button>
      </h2>
      {open && (
        <div id={id} className="px-2 pb-2">
          {children}
        </div>
      )}
    </section>
  );
}

const matches = (card, query) => {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  const code = (card.code || "").toLowerCase();
  if (code === q || code === `r-${q}` || code.replace("r-", "") === q.replace(/^r-?/, "")) return true;
  return `${card.firstName} ${card.lastName}`.toLowerCase().includes(q);
};

const LOG_LABEL = { mid: "Mid", skip: "Skipped" };

const when = (at) => new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function Recent({ log, onJump }) {
  if (!log?.length) return null;
  return (
    <section className="rounded-[22px] border border-line bg-paper/60 px-2 py-2">
      <h2 className="px-2 pb-1 pt-1 font-display text-sm uppercase tracking-[0.16em] text-ink">Recent</h2>
      <ul>
        {log.map((entry) => (
          <li key={`${entry.type}:${entry.at}`}>
            <button
              type="button"
              onClick={() => onJump(entry.rusheeId)}
              disabled={!entry.rusheeId}
              className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl px-2 text-left text-sm hover:bg-mist"
            >
              <span className="min-w-0 truncate text-ink">
                <span className="font-semibold">{LOG_LABEL[entry.type] || entry.type}</span> · {entry.rushee || "A rushee"}
                {entry.undone && <span className="text-muted"> (undone)</span>}
              </span>
              <span className="shrink-0 text-xs text-muted">
                {entry.by} · {when(entry.at)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function RunQueue({ queue, floorId, nextId, passed, locked, onPick }) {
  const [opened, setOpened] = useState(() => new Set());
  const [query, setQuery] = useState("");
  const [flash, setFlash] = useState(null);
  const flashTimer = useRef(null);

  const sections = useMemo(
    () => [...queue.columns.map((c) => ({ key: c.key, label: c.label, cards: c.cards })), { key: VOTED, label: "Voted on", cards: queue.voted || [] }],
    [queue]
  );
  const all = useMemo(() => sections.flatMap((s) => s.cards), [sections]);
  const working = all.find((c) => c.id === floorId)?.column || all.find((c) => c.id === nextId)?.column || sections[0].key;
  const hits = useMemo(() => new Set(all.filter((c) => matches(c, query)).map((c) => c.id)), [all, query]);
  const shownIds = flash ? new Set([flash]) : hits;

  useEffect(() => () => clearTimeout(flashTimer.current), []);

  const scrollTo = (id) => requestAnimationFrame(() => document.getElementById(`queue-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));

  const reveal = (id) => {
    const card = all.find((c) => c.id === id);
    if (!card) return;
    setOpened((current) => new Set(current).add(card.column));
    scrollTo(id);
  };

  const jump = (id) => {
    if (!id) return;
    setQuery("");
    setFlash(id);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlash(null), FLASH_MS);
    reveal(id);
  };

  const search = (value) => {
    setQuery(value);
    setFlash(null);
    const first = all.find((c) => matches(c, value));
    if (first) scrollTo(first.id);
  };

  const toggle = (key) =>
    setOpened((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const card = (c, current) => (
    <li key={c.id}>
      <QueueCard
        card={c}
        onFloor={c.id === floorId}
        current={current && c.id === nextId}
        done={c.column !== VOTED && passed.has(`${c.id}:${c.column}`)}
        disabled={locked && c.id !== floorId}
        highlight={shownIds.has(c.id)}
        onPick={onPick}
      />
    </li>
  );

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor="queue-search" className="sr-only">Find a rushee by name or code</label>
        <div className="relative">
          <MagnifyingGlassIcon className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <input
          id="queue-search"
          type="search"
          value={query}
          onChange={(e) => search(e.target.value)}
          placeholder="Find by name or code"
          autoComplete="off"
          className="min-h-12 w-full rounded-full border border-line bg-paper pl-10 pr-4 text-base text-ink outline-none focus:border-navy"
          />
        </div>
        {query.trim() && (
          <p className="mt-1 px-4 text-xs text-muted" aria-live="polite">
            {hits.size ? `${hits.size} ${hits.size === 1 ? "match" : "matches"}` : "No rushee matches that."}
          </p>
        )}
      </div>
      {sections.map((section) => {
        const pinned = section.key === working;
        const open = pinned || opened.has(section.key) || section.cards.some((c) => shownIds.has(c.id));
        return (
          <Section key={section.key} title={section.label} count={section.cards.length} open={open} pinned={pinned} onToggle={() => toggle(section.key)}>
            {section.key === VOTED && (
              <p className="px-2 pb-2 text-xs text-muted">If a vote went wrong, put the rushee back on the floor and run it again. Only the newest vote counts at the reveal.</p>
            )}
            {section.cards.length ? (
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">{section.cards.map((c) => card(c, section.key !== VOTED))}</ul>
            ) : (
              <p className="rounded-[18px] border border-dashed border-line px-4 py-5 text-center text-sm text-muted">No one in {section.label}.</p>
            )}
          </Section>
        );
      })}
      {queue.counts.UNSORTED ? <p className="px-1 text-sm text-muted">Still unsorted: {queue.counts.UNSORTED} (not in the queue)</p> : null}
      <Recent log={queue.log} onJump={jump} />
    </div>
  );
}
