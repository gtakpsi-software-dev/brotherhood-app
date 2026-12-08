import { ratingColor, ratingInk } from "./ratingScale";

export default function RatingChips({ rubric, ratings }) {
  const labels = new Map(rubric.categories.map((c) => [c.key, c.label]));
  const keys = [...rubric.categories.map((c) => c.key), ...Object.keys(ratings).filter((k) => !labels.has(k))];
  return (
    <ul className="flex flex-wrap gap-1.5">
      {keys
        .filter((key) => key in ratings)
        .map((key) => {
          const value = ratings[key];
          return (
            <li key={key} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-mist py-0.5 pl-2.5 pr-0.5 text-xs text-ink-soft">
              {labels.get(key) || key}
              <span
                className="flex h-5 min-w-5 items-center justify-center rounded-full px-1 font-semibold"
                style={typeof value === "number" ? { background: ratingColor(rubric, value), color: ratingInk(rubric, value) } : undefined}
              >
                {typeof value === "number" ? value : "–"}
              </span>
            </li>
          );
        })}
    </ul>
  );
}
