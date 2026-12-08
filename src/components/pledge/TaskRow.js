import Link from "next/link";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import StatusChip from "./StatusChip";
import { TASK_STATUS, dueLabel } from "./programText";

export default function TaskRow({ task }) {
  return (
    <li>
      <Link href={`/pledge/tasks/${task.id}`} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-mist/60 sm:px-5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.95rem] font-medium text-ink">{task.title}</p>
          <p className="mt-0.5 truncate text-xs text-muted">
            {dueLabel(task.dueAt)}
            {task.group && ` · ${task.group}`}
            {task.late && " · late"}
          </p>
          {task.reviewComment && <p className="mt-1 line-clamp-2 text-xs text-danger">{task.reviewComment}</p>}
        </div>
        <StatusChip map={TASK_STATUS} status={task.status} />
        <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted" aria-hidden />
      </Link>
    </li>
  );
}
