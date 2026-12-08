import { ratingColor, ratingInk } from "./ratingScale";

const SIZES = {
  screen: {
    list: "gap-[1.1vh]",
    chip: "gap-[1vh] py-[0.6vh] pl-[1.6vh] pr-[0.6vh] text-[2.1vh]",
    badge: "h-[3.4vh] min-w-[4.8vh] px-[0.9vh] text-[2.1vh]",
    meta: "mt-[1.5vh] text-[2.1vh]",
  },
  panel: {
    list: "gap-1.5",
    chip: "gap-1.5 py-0.5 pl-2.5 pr-0.5 text-xs",
    badge: "h-5 min-w-8 px-1.5 text-xs",
    meta: "mt-2 text-xs",
  },
};

const TONES = {
  dark: { chip: "border-paper/15 bg-paper/[0.06] text-paper/85", overall: "border-paper/40 bg-paper/[0.14] text-paper", empty: "bg-paper/10 text-paper/60", meta: "text-paper/60" },
  light: { chip: "border-line bg-mist text-ink-soft", overall: "border-navy/25 bg-paper text-ink", empty: "bg-line text-muted", meta: "text-muted" },
};

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function Chip({ label, value, scores, size, tone, strong = false }) {
  const rated = typeof value === "number";
  return (
    <li className={`inline-flex items-center rounded-full border ${strong ? `${tone.overall} font-semibold` : tone.chip} ${size.chip}`}>
      {label}
      <span
        className={`flex items-center justify-center rounded-full font-semibold tabular-nums ${rated ? "" : tone.empty} ${size.badge}`}
        style={rated ? { background: ratingColor(scores, value), color: ratingInk(scores, value) } : undefined}
      >
        {rated ? value.toFixed(1) : "–"}
      </span>
    </li>
  );
}

export default function ScoreAverages({ scores, size = "panel", tone = "light", className = "" }) {
  if (!scores) return null;
  const s = SIZES[size];
  const t = TONES[tone];
  return (
    <div className={className}>
      <ul className={`flex flex-wrap items-center ${s.list}`} aria-label="Average ratings">
        <Chip label="Overall" value={scores.overall} scores={scores} size={s} tone={t} strong />
        {scores.categories.map((c) => (
          <Chip key={c.key} label={c.label} value={c.average} scores={scores} size={s} tone={t} />
        ))}
      </ul>
      <p className={`${s.meta} ${t.meta}`}>
        {plural(scores.comments, "comment", "comments")} · {plural(scores.raters, "brother", "brothers")} rated
      </p>
    </div>
  );
}
