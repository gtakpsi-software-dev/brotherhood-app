"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import Hero from "@/components/feedback/Hero";
import BoardCard from "@/components/rush/BoardCard";
import CardSheet from "@/components/rush/CardSheet";
import LiveGate from "@/components/rush/LiveGate";
import useEligibility from "@/components/rush/useEligibility";
import usePoll from "@/components/rush/usePoll";
import useShowNames from "@/components/rush/useShowNames";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const POLL_MS = 3000;
const CONFLICT = 409;
const BOARD_ONLY = { title: "Sorting board", description: "The sorting board is for bid committee right now." };

const placed = (cards, card, column, beforeId) => {
  const rest = cards.filter((c) => c.code !== card.code);
  const moved = { ...card, column };
  const index = beforeId ? rest.findIndex((c) => c.code === beforeId) : -1;
  if (index >= 0) return [...rest.slice(0, index), moved, ...rest.slice(index)];
  const lastInColumn = rest.reduce((last, c, i) => (c.column === column ? i : last), -1);
  return lastInColumn >= 0 ? [...rest.slice(0, lastInColumn + 1), moved, ...rest.slice(lastInColumn + 1)] : [...rest, moved];
};

function useBoard(showNames) {
  const [board, setBoard] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState("");
  const version = useRef(undefined);
  const busy = useRef(false);

  const load = useCallback(
    async (full = false) => {
      if (busy.current && !full) return;
      busy.current = true;
      try {
        const { data } = await rushAPI.board(full ? undefined : version.current, showNames);
        const skew = new Date(data.data.now).getTime() - Date.now();
        setNow(Date.now() + skew);
        if (!data.data.unchanged) {
          version.current = data.data.version;
          setBoard(data.data);
        }
        setError("");
      } catch (err) {
        setError(errorMessage(err, "Couldn't load the board."));
      } finally {
        busy.current = false;
      }
    },
    [showNames]
  );

  useEffect(() => {
    load(true);
  }, [load]);
  usePoll(load, POLL_MS);

  const shown = useEligibility(board);

  return { board: shown, setBoard, now, error, setError, reload: () => load(true) };
}

function Column({ column, cards, board, now, drag, onDragState, onDrop, onOpen }) {
  const list = useRef(null);
  const canEdit = board.canEdit;
  const target = drag?.over?.column === column.key ? drag.over.beforeId : undefined;

  const beforeAt = (y) => {
    const nodes = [...list.current.querySelectorAll("[data-code]")].filter((n) => n.dataset.code !== drag?.code);
    const next = nodes.find((n) => {
      const box = n.getBoundingClientRect();
      return y < box.top + box.height / 2;
    });
    return next ? next.dataset.code : null;
  };

  const dropProps = canEdit
    ? {
        onDragOver: (e) => {
          if (!drag) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          const beforeId = beforeAt(e.clientY);
          if (drag.over?.column !== column.key || drag.over?.beforeId !== beforeId) onDragState({ ...drag, over: { column: column.key, beforeId } });
        },
        onDrop: (e) => {
          e.preventDefault();
          onDrop(column.key, beforeAt(e.clientY));
        },
      }
    : {};

  const line = <div aria-hidden className="h-1 rounded-full bg-gold-bright" />;

  return (
    <section className={`flex min-w-0 flex-col rounded-[24px] border p-2.5 transition-colors ${target !== undefined ? "border-navy/40 bg-navy/5" : "border-line bg-paper/60"}`} {...dropProps}>
      <header className="flex items-baseline justify-between gap-2 px-1.5 pb-2 pt-1">
        <h2 className="truncate font-display text-xs uppercase tracking-[0.16em] text-ink">{column.label}</h2>
        <span className="text-xs text-muted">{cards.length}</span>
      </header>
      <ul ref={list} className="flex min-h-24 flex-1 flex-col gap-2">
        {cards.map((card) => (
          <li key={card.code} className="space-y-2" data-code={card.code}>
            {target === card.code && line}
            <BoardCard
              card={card}
              tags={board.tags}
              now={now}
              revealed={board.revealed}
              dragging={drag?.code === card.code}
              role="button"
              tabIndex={0}
              draggable={canEdit}
              onClick={() => onOpen(card.code)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen(card.code))}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", card.code);
                onDragState({ code: card.code, over: null });
              }}
              onDragEnd={() => onDragState(null)}
              aria-label={`${card.code}, ${column.label}. Open details`}
            />
          </li>
        ))}
        {target === null && cards.length > 0 && <li>{line}</li>}
        {!cards.length && (
          <li className={`flex flex-1 items-center justify-center rounded-[18px] border border-dashed px-3 py-6 text-center text-xs ${target === null ? "border-navy bg-paper text-navy" : "border-line text-muted"}`}>
            {canEdit ? "Drop cards here" : "Empty"}
          </li>
        )}
      </ul>
    </section>
  );
}

function PhoneBoard({ board, now, byColumn, onOpen }) {
  const track = useRef(null);
  const pills = useRef(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const list = pills.current;
    const pill = list?.children[active];
    if (pill) list.scrollTo({ left: pill.offsetLeft - list.clientWidth / 2 + pill.clientWidth / 2, behavior: "smooth" });
  }, [active]);

  const go = (index) => {
    const node = track.current;
    node?.scrollTo({ left: index * node.clientWidth, behavior: "smooth" });
    setActive(index);
  };

  const onScroll = () => {
    const node = track.current;
    if (!node) return;
    const index = Math.round(node.scrollLeft / node.clientWidth);
    if (index !== active) setActive(index);
  };

  return (
    <div className="md:hidden">
      <div className="sticky top-header z-20 border-b border-line bg-mist/95 backdrop-blur">
        <div ref={pills} role="tablist" aria-label="Columns" className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 py-2.5">
          {board.columns.map((c, index) => (
            <button
              key={c.key}
              type="button"
              role="tab"
              aria-selected={active === index}
              onClick={() => go(index)}
              className={`min-h-10 shrink-0 rounded-full border px-3.5 text-sm ${active === index ? "border-navy bg-navy text-paper" : "border-line bg-paper text-ink-soft"}`}
            >
              {c.label} <span className={active === index ? "text-paper/75" : "text-muted"}>{byColumn[c.key].length}</span>
            </button>
          ))}
        </div>
      </div>
      <div ref={track} onScroll={onScroll} className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto">
        {board.columns.map((c) => (
          <div key={c.key} className="w-full shrink-0 snap-start px-4 py-4">
            {byColumn[c.key].length ? (
              <ul className="space-y-2">
                {byColumn[c.key].map((card) => (
                  <li key={card.code}>
                    <BoardCard card={card} tags={board.tags} now={now} revealed={board.revealed} role="button" tabIndex={0} onClick={() => onOpen(card.code)} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-[18px] border border-dashed border-line px-4 py-10 text-center text-sm text-muted">No one in {c.label}.</p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function Sorting({ live }) {
  const { season } = live;
  const [canReveal, setCanReveal] = useState(false);
  const [showNames, toggleNames] = useShowNames(canReveal);
  const { board, setBoard, now, error, setError, reload } = useBoard(showNames);
  const [drag, setDrag] = useState(null);
  const [openCode, setOpenCode] = useState(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (board) setCanReveal(board.canReveal);
  }, [board]);

  const change = async (card, changes) => {
    const before = board.cards;
    const moving = changes.column !== undefined || changes.beforeId !== undefined;
    const optimistic = moving ? placed(before, { ...card, ...changes }, changes.column ?? card.column, changes.beforeId) : before.map((c) => (c.code === card.code ? { ...c, ...changes } : c));
    setBoard((current) => ({ ...current, cards: optimistic }));
    setNotice("");
    try {
      const { data } = await rushAPI.moveCard(card.code, { ...changes, version: card.version });
      setBoard((current) => ({ ...current, cards: current.cards.map((c) => (c.code === card.code ? { ...c, version: data.data.card.version } : c)) }));
      return null;
    } catch (err) {
      setBoard((current) => ({ ...current, cards: before }));
      const message = errorMessage(err, "Couldn't move the card.");
      if (err.response?.status === CONFLICT || err.response?.status === 400) reload();
      setNotice(message);
      return message;
    }
  };

  const drop = (column, beforeId) => {
    const current = drag;
    setDrag(null);
    if (!current) return;
    const card = board.cards.find((c) => c.code === current.code);
    if (!card) return;
    const inColumn = board.cards.filter((c) => c.column === column);
    const index = inColumn.findIndex((c) => c.code === card.code);
    const nextCode = index >= 0 ? inColumn[index + 1]?.code || null : undefined;
    if (card.column === column && (beforeId === nextCode || beforeId === card.code)) return;
    change(card, card.column === column ? { beforeId } : { column, beforeId });
  };

  let body;
  if (!board) body = error ? null : <Spinner />;
  else if (!board.cards.length) body = <EmptyState title="No rushees yet" description="Cards appear here as rushees register." />;
  else {
    const byColumn = Object.fromEntries(board.columns.map((c) => [c.key, board.cards.filter((card) => card.column === c.key)]));
    body = (
      <>
        <PhoneBoard board={board} now={now} byColumn={byColumn} onOpen={setOpenCode} />
        <div className="hidden overflow-x-auto px-8 pb-10 pt-6 md:block">
          <div className="flex min-w-max gap-3 xl:min-w-0">
            {board.columns.map((c) => (
              <div key={c.key} className="w-60 shrink-0 xl:w-auto xl:min-w-0 xl:flex-1">
                <Column column={c} cards={byColumn[c.key]} board={board} now={now} drag={drag} onDragState={setDrag} onDrop={drop} onOpen={setOpenCode} />
              </div>
            ))}
          </div>
        </div>
      </>
    );
  }

  const open = openCode && board?.cards.find((c) => c.code === openCode);
  const description = board ? `${board.cards.length} rushees · ${board.canEdit ? "drag or tap a card to move it" : "read-only"}` : null;

  return (
    <>
      <Hero eyebrow={`Rush · ${season.name}`} title="Sorting board" description={description} width="max-w-none">
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          {live.can("rush.bidcom") && <Button href="/rush/bidcom" size="sm" variant="light">Bid committee</Button>}
          <Button href="/rush" size="sm" variant="light">Roster</Button>
          {canReveal && (
            <Button size="sm" variant={showNames ? "gold" : "light"} onClick={toggleNames} aria-pressed={showNames}>
              {showNames ? "Hide names" : "Show names"}
            </Button>
          )}
        </div>
      </Hero>
      {(notice || error) && (
        <div className="space-y-2 px-4 pt-4 md:px-8">
          <Notice tone="error">{notice}</Notice>
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      <div className="w-full flex-1">{body}</div>
      {open && <CardSheet key={`${open.code}-${open.version}`} card={open} board={board} now={now} onClose={() => setOpenCode(null)} onChange={change} />}
    </>
  );
}

export default function SortingPage() {
  return (
    <ProtectedRoute role="brother">
      <LiveGate permission="rush.sorting.view" denied={BOARD_ONLY}>{(live) => <Sorting live={live} />}</LiveGate>
    </ProtectedRoute>
  );
}
