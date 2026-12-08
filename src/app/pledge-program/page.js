"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { pledgeProgramAPI } from "@/lib/pledgeProgramApi";
import { errorMessage } from "@/lib/feedbackFormat";
import Hero from "@/components/feedback/Hero";
import ProgramGate from "@/components/pledge/ProgramGate";
import StatusChip from "@/components/pledge/StatusChip";
import { KIND_LABEL, PAIR_STATUS, SESSION_STATUS, card, dueLabel, heading, plural } from "@/components/pledge/programText";
import Avatar from "@/components/ui/Avatar";
import Button from "@/components/ui/Button";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

function Section({ title, children }) {
  return (
    <section className={`${card} overflow-hidden`}>
      <h2 className={`${heading} border-b border-line px-4 py-4 sm:px-5`}>{title}</h2>
      {children}
    </section>
  );
}

function BrotherProgram({ access }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    pledgeProgramAPI
      .brother()
      .then(({ data: res }) => setData(res.data))
      .catch((err) => {
        setData({ mock: [], sessions: [] });
        setError(errorMessage(err, "Couldn't load your pledge program work."));
      });
  }, []);

  return (
    <>
      <Hero eyebrow="Pledge program" title="Mock interviews and scribing" description="The pledges you're paired with for mock interviews, and the feedback sessions you take notes in." width="max-w-3xl">
        {access.canManage && <Button href="/pledge-ed?tab=tasks" variant="light" size="sm">Pledge ed</Button>}
      </Hero>
      <div className="mx-auto w-full max-w-3xl flex-1 space-y-5 px-4 py-4 sm:px-8 sm:py-8">
        <Notice tone="error">{error}</Notice>
        {!data ? (
          <Spinner />
        ) : (
          <>
            <Section title="Your mock interviews">
              {data.mock.length ? (
                <ul className="divide-y divide-line">
                  {data.mock.map((m) => (
                    <li key={m.id}>
                      <Link href={`/pledge-program/mock/${m.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-mist/60 sm:px-5">
                        <Avatar name={m.pledge.name} photoUrl={m.pledge.photoUrl} size="md" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[0.95rem] font-medium text-ink">{m.pledge.name}</p>
                          <p className="truncate text-xs text-muted">
                            {m.round.title} · {dueLabel(m.round.dueAt)}
                            {m.notes && ` · ${m.notes}`}
                          </p>
                        </div>
                        <StatusChip map={PAIR_STATUS} status={m.overdue ? "overdue" : m.status} />
                        <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-6 text-sm text-muted">No pledges are paired with you right now.</p>
              )}
            </Section>
            <Section title="Feedback sessions">
              {data.sessions.length ? (
                <ul className="divide-y divide-line">
                  {data.sessions.map((s) => (
                    <li key={s.id}>
                      <Link href={`/pledge-ed/sessions/${s.id}`} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-mist/60 sm:px-5">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[0.95rem] font-medium text-ink">{s.title}</p>
                          <p className="text-xs text-muted">{KIND_LABEL[s.kind]} · {plural(s.pledges, "pledge")}</p>
                        </div>
                        <StatusChip map={SESSION_STATUS} status={s.status} />
                        <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-6 text-sm text-muted">Pledge eds add scribes to each session. Sessions you can take notes in show up here.</p>
              )}
            </Section>
          </>
        )}
      </div>
    </>
  );
}

export default function BrotherProgramPage() {
  return <ProgramGate need="brother">{(access) => <BrotherProgram access={access} />}</ProgramGate>;
}
