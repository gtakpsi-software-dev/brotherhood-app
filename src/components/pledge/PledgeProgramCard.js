"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { pledgeProgramAPI } from "@/lib/pledgeProgramApi";
import { useAuth } from "@/lib/AuthContext";
import DashCard, { Stat } from "@/components/home/DashCard";
import StatusChip from "./StatusChip";
import { PAIR_STATUS, TASK_STATUS, dueLabel } from "./programText";

const SHOWN = 3;

function Body({ data }) {
  const open = data.tasks.filter((t) => t.bucket !== "done");
  const overdue = open.filter((t) => t.bucket === "overdue").length;
  const week = open.filter((t) => t.bucket === "week").length;
  const pair = data.mock.find((m) => m.status !== "done") || data.mock[0];
  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        <Stat value={overdue} label="Overdue" tone={overdue ? "text-danger" : "text-success"} />
        <Stat value={week} label="Due this week" />
        <Stat value={data.feedback.length + data.mock.filter((m) => m.feedback).length} label="Feedback" tone="text-navy" />
      </div>
      {open.length > 0 && (
        <ul className="mt-5 divide-y divide-line">
          {open.slice(0, SHOWN).map((t) => (
            <li key={t.id}>
              <Link href={`/pledge/tasks/${t.id}`} className="flex min-h-12 items-center gap-3 py-2 hover:text-navy">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-ink">{t.title}</span>
                  <span className="block truncate text-xs text-muted">{dueLabel(t.dueAt)}</span>
                </span>
                <StatusChip map={TASK_STATUS} status={t.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {pair && (
        <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
          Mock interview with <span className="text-ink">{pair.brother.name}</span>
          <StatusChip map={PAIR_STATUS} status={pair.status} />
        </p>
      )}
      {!open.length && !pair && <p className="mt-5 text-sm text-muted">Nothing due right now.</p>}
    </>
  );
}

export default function PledgeProgramCard() {
  const { hasFeature } = useAuth();
  const on = hasFeature("pledgeProgram");
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!on) return;
    pledgeProgramAPI.me().then(({ data: res }) => setData(res.data)).catch(() => setData(null));
  }, [on]);

  if (!on || !data?.term) return null;
  return (
    <DashCard title="Pledge program" action={{ href: "/pledge", label: "Open" }}>
      <Body data={data} />
    </DashCard>
  );
}
