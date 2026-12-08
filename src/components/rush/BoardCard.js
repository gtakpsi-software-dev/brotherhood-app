import { ChatBubbleLeftEllipsisIcon } from "@heroicons/react/24/outline";
import BlindPhoto from "./BlindPhoto";
import IneligibleChip from "./IneligibleChip";
import { TAG_COLORS, displayName } from "./bidcomText";

const RECENT_MS = 15 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

export const ago = (iso, now) => {
  const minutes = Math.floor((now - new Date(iso).getTime()) / MINUTE_MS);
  return minutes < 1 ? "just now" : `${minutes}m ago`;
};

export const recentlyMoved = (card, now) => Boolean(card.movedBy && card.movedAt && now - new Date(card.movedAt).getTime() < RECENT_MS);

export function TagChip({ tag }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[0.7rem] leading-tight ${TAG_COLORS[tag.color] || TAG_COLORS.gray}`}>{tag.label}</span>;
}

export default function BoardCard({ card, tags, now, revealed, dragging, ...props }) {
  const named = displayName(card) !== card.code;
  const cardTags = card.tags.map((key) => tags.find((t) => t.key === key)).filter(Boolean);
  const moved = recentlyMoved(card, now);
  return (
    <div
      className={`flex w-full items-start gap-2.5 rounded-[18px] border bg-paper p-2.5 text-left shadow-[0_1px_0_rgba(20,33,61,0.04)] transition ${
        dragging ? "border-navy/40 opacity-40" : moved ? "border-gold/60" : "border-line"
      }`}
      {...props}
    >
      {"hasPhoto" in card && <BlindPhoto rushee={card} revealed={revealed} className="h-11 w-9 rounded-xl text-xs" />}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className="font-display text-base leading-tight tracking-[0.08em] text-navy">{card.code}</p>
          {card.notes && <ChatBubbleLeftEllipsisIcon className="h-3.5 w-3.5 shrink-0 text-muted" aria-label="Has notes" />}
        </div>
        {named && <p className="truncate text-sm font-semibold leading-tight text-ink">{displayName(card)}</p>}
        {(cardTags.length > 0 || card.eligible) && (
          <div className="mt-1.5 flex flex-wrap gap-1 empty:hidden">
            {cardTags.map((t) => (
              <TagChip key={t.key} tag={t} />
            ))}
            <IneligibleChip eligible={card.eligible} compact />
          </div>
        )}
        {moved && <p className="mt-1 text-[0.7rem] leading-snug text-gold-deep">Moved by {card.movedBy.name} · {ago(card.movedAt, now)}</p>}
      </div>
    </div>
  );
}
