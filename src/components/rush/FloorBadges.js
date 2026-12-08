import { CheckIcon } from "@heroicons/react/24/solid";
import { COLUMN_LABEL } from "./voteText";

const SIZES = {
  screen: { list: "gap-[1vh]", badge: "gap-[0.6vh] px-[1.5vh] py-[0.7vh] text-[2.1vh]", icon: "h-[2.2vh] w-[2.2vh]" },
  panel: { list: "gap-1.5", badge: "gap-1 px-2.5 py-0.5 text-xs", icon: "h-3.5 w-3.5" },
};

const TONES = {
  dark: {
    on: "border-gold-light bg-gold-light text-navy-deep",
    off: "border-paper/25 text-paper/55",
    bad: "border-danger bg-danger text-paper",
    column: "border-gold-light/60 bg-gold-light/10 text-gold-light",
  },
  light: {
    on: "border-navy bg-navy text-paper",
    off: "border-line bg-paper text-muted",
    bad: "border-danger bg-danger text-paper",
    column: "border-gold/50 bg-gold-soft text-gold-deep",
  },
};

const PIS = {
  completed: { label: "PIS done", look: "on", done: true },
  noShow: { label: "PIS no-show", look: "bad", done: false },
};
const PIS_NOT_DONE = { label: "PIS not done", look: "off", done: false };

function Badge({ look, done, size, children }) {
  return (
    <li className={`inline-flex items-center whitespace-nowrap rounded-full border font-semibold ${look} ${size.badge}`}>
      {done && <CheckIcon className={`shrink-0 ${size.icon}`} aria-hidden />}
      {children}
    </li>
  );
}

export function ColumnBadge({ column, size = "panel", tone = "light", className = "" }) {
  if (!column) return null;
  const s = SIZES[size];
  return (
    <ul className={`flex ${className}`} aria-label="Board column">
      <Badge look={TONES[tone].column} size={s}>{COLUMN_LABEL[column] || column}</Badge>
    </ul>
  );
}

export default function AttendanceBadges({ attendance, size = "panel", tone = "light", className = "" }) {
  if (!attendance) return null;
  const s = SIZES[size];
  const t = TONES[tone];
  const pis = PIS[attendance.pis] || PIS_NOT_DONE;
  return (
    <ul className={`flex flex-wrap items-center ${s.list} ${className}`} aria-label="Attendance">
      {attendance.nights.map((n) => (
        <Badge key={n.id} look={n.attended ? t.on : t.off} done={n.attended} size={s}>
          <span className="sr-only">{n.attended ? "Attended " : "Missed "}</span>
          {n.name}
        </Badge>
      ))}
      <Badge look={t[pis.look]} done={pis.done} size={s}>{pis.label}</Badge>
    </ul>
  );
}
