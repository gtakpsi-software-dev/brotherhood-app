import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { timeIn } from "./rushFormat";

export default function CheckedIn({ season, record, already, name }) {
  return (
    <div role="status" className="flex items-center gap-3 rounded-[24px] border border-success/25 bg-success/10 px-4 py-4">
      <CheckCircleIcon className="h-9 w-9 shrink-0 text-success" aria-hidden />
      <div className="min-w-0">
        <p className="font-display text-base uppercase tracking-[0.1em] text-success">{already ? "Already checked in" : "Checked in"}</p>
        <p className="text-sm text-ink-soft">
          {name ? `${name} · ` : ""}
          {timeIn(season, record.at)} by {record.checkedInBy.name}
        </p>
      </div>
    </div>
  );
}
