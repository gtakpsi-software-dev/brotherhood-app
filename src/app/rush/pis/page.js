"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import Hero from "@/components/feedback/Hero";
import LiveGate from "@/components/rush/LiveGate";
import PisAvailability from "@/components/rush/PisAvailability";
import RusheePhoto from "@/components/rush/RusheePhoto";
import { PIS_STATUS, slotWhen } from "@/components/rush/pisText";
import { fullName } from "@/components/rush/rushFormat";
import Button from "@/components/ui/Button";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const heading = "font-display text-sm uppercase tracking-[0.18em] text-ink";

function InterviewRow({ interview, timezone }) {
  const status = PIS_STATUS[interview.status] || PIS_STATUS.scheduled;
  const partners = interview.interviewers.filter((i) => !i.me).map((i) => i.name);
  return (
    <li>
      <Link href={`/rush/pis/${interview.id}`} className="flex items-center gap-3 rounded-[24px] border border-line bg-paper p-3 transition-colors hover:border-navy/40 active:bg-mist">
        <RusheePhoto rushee={interview.rushee} className="h-14 w-12 rounded-2xl text-sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold text-ink">{fullName(interview.rushee)}</p>
          <p className="text-sm text-ink-soft">{slotWhen(interview, timezone)}</p>
          <p className="truncate text-xs text-muted">{partners.length ? `With ${partners.join(", ")}` : "Just you so far"}</p>
        </div>
        <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs ${status.className}`}>{status.label}</span>
        <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted" aria-hidden />
      </Link>
    </li>
  );
}

function MyInterviews({ season, onManage }) {
  const [state, setState] = useState({ data: null, error: "" });

  useEffect(() => {
    rushAPI
      .pisMine()
      .then(({ data }) => {
        setState({ data: data.data, error: "" });
        onManage(data.data.canManage);
      })
      .catch((err) => setState({ data: null, error: errorMessage(err, "Couldn't load your interviews.") }));
  }, [onManage]);

  const { data, error } = state;
  if (!data) return error ? <Notice tone="error">{error}</Notice> : <Spinner />;
  if (!data.interviews.length) {
    return <p className="rounded-[24px] border border-dashed border-line px-5 py-6 text-center text-sm text-muted">No interviews yet. Once the PIS chair builds the schedule, yours show up here.</p>;
  }
  return (
    <ul className="space-y-2.5">
      {data.interviews.map((interview) => (
        <InterviewRow key={interview.id} interview={interview} timezone={season.timezone} />
      ))}
    </ul>
  );
}

function Pis({ live }) {
  const { season } = live;
  const [canManage, setCanManage] = useState(false);
  return (
    <>
      <Hero eyebrow={`Rush · ${season.name}`} title="PIS" description="Your interviews, and the times you can interview." width="max-w-3xl">
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button href="/rush" size="sm" variant="light">Rush</Button>
          {canManage && <Button href="/rush/admin?tab=pis" size="sm" variant="light">Schedule board</Button>}
        </div>
      </Hero>
      <div className="mx-auto w-full max-w-3xl flex-1 space-y-8 px-4 py-5 sm:px-8 sm:py-8">
        <section className="space-y-3">
          <h2 className={heading}>Your interviews</h2>
          <MyInterviews season={season} onManage={setCanManage} />
        </section>
        <section className="space-y-3">
          <div>
            <h2 className={heading}>When can you interview?</h2>
            <p className="mt-1 text-sm text-muted">Tap every time you could sit in on a PIS. You won&apos;t get two at once.</p>
          </div>
          <PisAvailability timezone={season.timezone} />
        </section>
      </div>
    </>
  );
}

export default function PisPage() {
  return (
    <ProtectedRoute role="brother">
      <LiveGate>{(live) => <Pis live={live} />}</LiveGate>
    </ProtectedRoute>
  );
}
