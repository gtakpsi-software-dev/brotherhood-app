"use client";

import { useEffect, useState } from "react";
import { pointsAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import Hero from "@/components/feedback/Hero";
import FeatureOff from "@/components/points/FeatureOff";
import { SOURCE_LABEL, differenceTone, eventDay, formatPoints, isFeatureOff, signed } from "@/components/points/pointsText";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import { PillSelect } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";
import Tag from "@/components/ui/Tag";

const card = "rounded-[30px] border border-line bg-paper";
const heading = "text-xs font-semibold uppercase tracking-[0.18em] text-ink-soft";

function Stat({ label, value, tone = "text-navy" }) {
  return (
    <div className="px-4 py-5 text-center sm:px-6">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">{label}</p>
      <p className={`mt-1 font-display text-3xl tabular-nums sm:text-4xl ${tone}`}>{value}</p>
    </div>
  );
}

function Section({ title, count, children }) {
  return (
    <section className={`${card} overflow-hidden`}>
      <h2 className={`${heading} flex items-baseline gap-2 border-b border-line px-5 py-4`}>
        {title}
        {count !== undefined && <span className="font-normal tracking-normal text-muted">{count}</span>}
      </h2>
      {children}
    </section>
  );
}

function Summary({ data }) {
  const difference = data.difference === null ? "—" : signed(data.difference);
  return (
    <div className={card}>
      <div className="grid grid-cols-3 divide-x divide-line">
        <Stat label="Total" value={formatPoints(data.total)} />
        <Stat label="Needed" value={formatPoints(data.needed)} tone="text-ink-soft" />
        <Stat label="Difference" value={difference} tone={differenceTone(data.difference)} />
      </div>
      <p className="border-t border-line px-5 py-3 text-center text-sm text-muted">
        {data.status ? `Status: ${data.status}` : "No status on file."}
        {data.needed === null && " Ask the points chair what you need this semester."}
      </p>
    </div>
  );
}

function MyPoints() {
  const [semester, setSemester] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [off, setOff] = useState(false);

  useEffect(() => {
    let cancelled = false;
    pointsAPI
      .me(semester)
      .then(({ data: res }) => !cancelled && setData(res.data))
      .catch((err) => {
        if (cancelled) return;
        if (isFeatureOff(err)) setOff(true);
        else setError(errorMessage(err, "Couldn't load your points."));
      });
    return () => {
      cancelled = true;
    };
  }, [semester]);

  if (off) return <FeatureOff what="Points" />;

  const label = data?.semester?.label;
  return (
    <>
      <Hero eyebrow={label ? `Points · ${label}` : "Points"} title="My points" description="Event check-ins count automatically. Everything else is added by the points chair." width="max-w-4xl">
        <div className="flex flex-wrap items-center gap-2">
          {data?.semesters?.length > 1 && (
            <PillSelect aria-label="Semester" value={semester || data.semester?.id || ""} onChange={(e) => setSemester(e.target.value)}>
              {data.semesters.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </PillSelect>
          )}
          {data?.can?.view && <Button href="/points/admin" variant="gold" size="sm">Chapter table</Button>}
        </div>
      </Hero>
      <div className="mx-auto w-full max-w-4xl flex-1 space-y-5 px-5 py-5 sm:px-8 sm:py-8">
        <Notice tone="error">{error}</Notice>
        {!data ? (
          !error && <Spinner />
        ) : !data.semester ? (
          <EmptyState
            title="No points semester yet"
            description="Points start counting once the points chair sets up this semester."
            action={data.can.manage ? <Button href="/points/admin?tab=setup">Set up a semester</Button> : null}
          />
        ) : (
          <>
            <Summary data={data} />
            <Section title="By category">
              {data.categories.length ? (
                <ul className="divide-y divide-line">
                  {data.categories.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-ink">{c.name}</p>
                        {c.capped && <p className="text-xs text-gold-deep">Capped at {formatPoints(c.cap)}</p>}
                      </div>
                      <span className={`shrink-0 font-display tabular-nums ${c.points ? "text-navy" : "text-muted"}`}>{formatPoints(c.points)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-6 text-sm text-muted">No categories yet.</p>
              )}
            </Section>
            <Section title="Events attended" count={data.attended.length}>
              {data.attended.length ? (
                <ul className="divide-y divide-line">
                  {data.attended.map((a) => (
                    <li key={a.eventId} className="flex items-center justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-ink">{a.name}</p>
                        <p className="text-xs text-muted">
                          {eventDay(a.startsAt)} · {a.category}
                          {a.late && " · Late"}
                        </p>
                      </div>
                      <span className="shrink-0 font-display tabular-nums text-navy">{signed(a.points)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-6 text-sm text-muted">No check-ins yet this semester.</p>
              )}
            </Section>
            <Section title="Adjustments" count={data.adjustments.length}>
              {data.adjustments.length ? (
                <ul className="divide-y divide-line">
                  {data.adjustments.map((a) => (
                    <li key={a.id} className="flex items-start justify-between gap-3 px-5 py-3">
                      <div className="min-w-0">
                        <p className="text-ink">{a.reason}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                          <span>{a.category}</span>
                          <span>{eventDay(a.createdAt)}</span>
                          {a.source !== "manual" && <Tag>{SOURCE_LABEL[a.source] || a.source}</Tag>}
                        </p>
                      </div>
                      <span className={`shrink-0 font-display tabular-nums ${a.points < 0 ? "text-danger" : "text-navy"}`}>{signed(a.points)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-6 text-sm text-muted">No adjustments.</p>
              )}
            </Section>
          </>
        )}
      </div>
    </>
  );
}

export default function PointsPage() {
  return (
    <ProtectedRoute>
      <MyPoints />
    </ProtectedRoute>
  );
}
