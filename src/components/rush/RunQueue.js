"use client";

import RusheePhoto from "./RusheePhoto";
import { factsLine } from "./voteText";

function QueueCard({ card, onFloor, current, done, disabled, onPick }) {
  return (
    <button
      type="button"
      onClick={() => onPick(card)}
      disabled={disabled}
      aria-pressed={onFloor}
      className={`flex w-full items-center gap-3 rounded-[18px] border p-2.5 text-left transition disabled:cursor-not-allowed ${
        onFloor ? "border-navy bg-navy text-paper" : current ? "border-gold bg-gold-soft" : "border-line bg-paper hover:border-navy/40"
      } ${done && !onFloor ? "opacity-55" : ""}`}
    >
      <RusheePhoto rushee={card} className="h-12 w-10 rounded-xl text-xs" />
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-base font-semibold leading-tight ${onFloor ? "text-paper" : "text-ink"}`}>
          {card.firstName} {card.lastName}
        </span>
        {factsLine(card) && <span className={`block truncate text-sm ${onFloor ? "text-paper/75" : "text-muted"}`}>{factsLine(card)}</span>}
      </span>
      {onFloor && <span className="shrink-0 rounded-full bg-gold px-2 py-0.5 text-[0.7rem] font-semibold uppercase tracking-[0.12em] text-navy-deep">Floor</span>}
      {done && !onFloor && <span className="shrink-0 text-xs text-muted">Passed</span>}
    </button>
  );
}

export default function RunQueue({ queue, floorId, nextId, passed, locked, onPick }) {
  return (
    <div className="space-y-5">
      {queue.columns.map((column) => (
        <section key={column.key}>
          <header className="mb-2 flex items-baseline justify-between px-1">
            <h2 className="font-display text-sm uppercase tracking-[0.16em] text-ink">{column.label}</h2>
            <span className="text-xs text-muted">{column.cards.length}</span>
          </header>
          {column.cards.length ? (
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {column.cards.map((card) => (
                <li key={card.id}>
                  <QueueCard
                    card={card}
                    onFloor={card.id === floorId}
                    current={card.id === nextId}
                    done={passed.has(`${card.id}:${card.column}`)}
                    disabled={locked && card.id !== floorId}
                    onPick={onPick}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-[18px] border border-dashed border-line px-4 py-5 text-center text-sm text-muted">No one in {column.label}.</p>
          )}
        </section>
      ))}
      <p className="px-1 text-sm text-muted">
        Voted on: {queue.counts.VOTED_ON || 0}
        {queue.counts.UNSORTED ? ` · Still unsorted: ${queue.counts.UNSORTED} (not in the queue)` : ""}
      </p>
    </div>
  );
}
