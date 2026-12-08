import RatingChips from "./RatingChips";
import { byNight, whenIn } from "./rushFormat";

export function CommentItem({ season, comment }) {
  return (
    <li className="rounded-[24px] border border-line bg-paper p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 truncate font-semibold text-ink">
          {comment.author.name}
          {comment.mine && <span className="ml-1.5 text-xs font-normal text-muted">(you)</span>}
        </p>
        <p className="shrink-0 text-xs text-muted">
          {whenIn(season, comment.editedAt || comment.createdAt)}
          {comment.editedAt && " · edited"}
        </p>
      </div>
      <div className="mt-2.5">
        <RatingChips rubric={season.rubric} ratings={comment.ratings} />
      </div>
      <p className="mt-2.5 whitespace-pre-line break-words text-[0.95rem] leading-relaxed text-ink-soft">{comment.text}</p>
    </li>
  );
}

export default function CommentList({ season, comments }) {
  return (
    <div className="space-y-6">
      {byNight(season, comments).map((group) => (
        <section key={group.nightId} className="space-y-3">
          <h3 className="font-display text-xs uppercase tracking-[0.18em] text-muted">
            {group.name} · {group.items.length}
          </h3>
          <ul className="space-y-3">
            {group.items.map((c) => (
              <CommentItem key={c.id} season={season} comment={c} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
