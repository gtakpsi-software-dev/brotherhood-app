"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DocumentDuplicateIcon } from "@heroicons/react/24/outline";
import { pledgeProgramAPI } from "@/lib/pledgeProgramApi";
import { errorMessage, formatDay } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";
import StatusChip from "./StatusChip";
import TaskEditor from "./TaskEditor";
import { SUBMISSION_LABEL, TASK_STATUS, card, chipClass, dueLabel, plural } from "./programText";

const VIEWS = [
  { key: "list", label: "Tasks" },
  { key: "grid", label: "Completion" },
  { key: "archived", label: "Archived" },
];

const CELL = {
  approved: "bg-success text-paper",
  submitted: "bg-gold-soft text-gold-deep",
  returned: "bg-danger/10 text-danger",
  missing: "bg-danger text-paper",
  todo: "bg-mist text-muted",
};
const CELL_TEXT = { approved: "Done", submitted: "In", returned: "Back", missing: "Miss", todo: "—" };

function Progress({ counts }) {
  const parts = [
    ["approved", "bg-success"],
    ["submitted", "bg-gold"],
    ["returned", "bg-danger/60"],
    ["missing", "bg-danger"],
  ];
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-mist" aria-hidden>
      {parts.map(([key, color]) => counts[key] > 0 && <div key={key} className={color} style={{ width: `${(counts[key] / Math.max(1, counts.assigned)) * 100}%` }} />)}
    </div>
  );
}

function TaskList({ tasks, archived, onDuplicate, busy }) {
  if (archived && !tasks.length) return <EmptyState title="Nothing archived" description="Archived tasks are hidden from pledges and show up here." />;
  if (!tasks.length) return <EmptyState title="No tasks yet" description="Create a paddle task, a weekly brief or a check-off item. Pledges see it on their pledge program page." />;
  return (
    <ul className={`${card} divide-y divide-line overflow-hidden`}>
      {tasks.map((t) => (
        <li key={t.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5">
          <Link href={`/pledge-ed/tasks/${t.id}`} className="min-w-0 flex-1 space-y-2 hover:text-navy">
            <div className="flex flex-wrap items-center gap-2">
              <p className="min-w-0 truncate font-medium text-ink">{t.title}</p>
              {t.counts.submitted > 0 && <span className={chipClass("gold")}>{t.counts.submitted} handed in</span>}
            </div>
            <p className="text-xs text-muted">
              {dueLabel(t.dueAt)} · {SUBMISSION_LABEL[t.submission]}
              {t.groupSubmission && " · per group"}
              {t.points ? ` · ${plural(t.points, "point")}` : ""}
            </p>
            <div className="flex items-center gap-3">
              <Progress counts={t.counts} />
              <span className="shrink-0 text-xs tabular-nums text-ink-soft">
                {t.counts.approved}/{t.counts.assigned} done
                {t.counts.missing > 0 && <span className="text-danger"> · {t.counts.missing} missing</span>}
              </span>
            </div>
          </Link>
          <Button size="sm" variant="ghost" onClick={() => onDuplicate(t)} disabled={busy} className="self-start sm:self-center">
            <DocumentDuplicateIcon className="h-4 w-4" aria-hidden />
            Duplicate
          </Button>
        </li>
      ))}
    </ul>
  );
}

function Grid({ data }) {
  if (!data.tasks.length) return <EmptyState title="Nothing to show" description="The grid fills in once there are tasks." />;
  return (
    <div className={`${card} overflow-x-auto`}>
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th className="sticky left-0 z-10 min-w-40 border-b border-line bg-paper px-4 py-3 text-left text-xs font-semibold uppercase tracking-[0.14em] text-ink-soft">Pledge</th>
            {data.tasks.map((t) => (
              <th key={t.id} className="min-w-24 max-w-36 border-b border-line px-2 py-3 text-left align-bottom text-xs font-normal text-ink-soft">
                <Link href={`/pledge-ed/tasks/${t.id}`} className="line-clamp-2 hover:text-navy">{t.title}</Link>
                {t.dueAt && <span className="block text-muted">{formatDay(t.dueAt)}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row) => (
            <tr key={row.pledge.id}>
              <th className="sticky left-0 z-10 truncate border-b border-line bg-paper px-4 py-2 text-left font-normal text-ink">{row.pledge.name}</th>
              {row.cells.map((cell, i) => (
                <td key={data.tasks[i].id} className="border-b border-line px-2 py-2">
                  {cell ? (
                    <span title={TASK_STATUS[cell.status].label} className={`flex h-7 items-center justify-center rounded-lg text-xs ${CELL[cell.status]}`}>
                      {CELL_TEXT[cell.status]}
                      {cell.late && cell.status !== "missing" ? "*" : ""}
                    </span>
                  ) : (
                    <span className="block text-center text-xs text-line">·</span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3">
        {["approved", "submitted", "returned", "missing", "todo"].map((s) => (
          <StatusChip key={s} map={TASK_STATUS} status={s} />
        ))}
        <span className="text-xs text-muted">* late</span>
      </div>
    </div>
  );
}

export default function TasksTab({ onChanged }) {
  const router = useRouter();
  const [view, setView] = useState("list");
  const [data, setData] = useState(null);
  const [pledges, setPledges] = useState([]);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = view === "grid" ? await pledgeProgramAPI.grid() : await pledgeProgramAPI.tasks(view === "archived");
      setData({ view, ...res.data.data });
    } catch (err) {
      setError(errorMessage(err, "Couldn't load tasks."));
      setData({ view, tasks: [], rows: [] });
    }
  }, [view]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    pledgeProgramAPI.people().then(({ data: res }) => setPledges(res.data.pledges)).catch(() => {});
  }, []);

  const duplicate = async (task) => {
    setBusy(true);
    try {
      const { data: res } = await pledgeProgramAPI.duplicateTask(task.id);
      router.push(`/pledge-ed/tasks/${res.data.id}?edit=1`);
    } catch (err) {
      setError(errorMessage(err, "Couldn't copy that task."));
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className="flex gap-1 rounded-full border border-line bg-paper p-1">
          {VIEWS.map((v) => (
            <button
              key={v.key}
              type="button"
              role="tab"
              aria-selected={view === v.key}
              onClick={() => setView(v.key)}
              className={`min-h-10 rounded-full px-4 text-sm sm:min-h-8 sm:text-xs ${view === v.key ? "bg-navy text-paper" : "text-ink-soft hover:text-navy"}`}
            >
              {v.label}
            </button>
          ))}
        </div>
        <Button size="sm" onClick={() => setEditing(true)}>New task</Button>
      </div>
      <Notice tone="error">{error}</Notice>
      {data?.view !== view ? <Spinner /> : view === "grid" ? <Grid data={data} /> : <TaskList tasks={data.tasks} archived={view === "archived"} onDuplicate={duplicate} busy={busy} />}
      {editing && (
        <TaskEditor
          pledges={pledges}
          onClose={() => setEditing(false)}
          onSaved={(task) => {
            setEditing(false);
            onChanged?.();
            router.push(`/pledge-ed/tasks/${task.id}`);
          }}
        />
      )}
    </div>
  );
}
