"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircleIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { eventsAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import Hero from "@/components/feedback/Hero";
import EventEditor from "@/components/points/EventEditor";
import FeatureOff from "@/components/points/FeatureOff";
import { AUDIENCE_LABEL, eventWhen, formatPoints, isFeatureOff } from "@/components/points/pointsText";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

function EventRow({ event, manage }) {
  const facts = [event.location, event.category, event.points ? `${formatPoints(event.points)} pts` : null].filter(Boolean).join(" · ");
  return (
    <li>
      <Link href={`/events/${event.id}`} className="flex min-h-16 items-center gap-3 px-5 py-3.5 hover:bg-mist active:bg-mist">
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-sm uppercase tracking-[0.1em] text-ink">{event.name}</p>
          <p className="mt-0.5 text-sm text-ink-soft">{eventWhen(event)}</p>
          {facts && <p className="truncate text-xs text-muted">{facts}</p>}
          <div className="mt-1.5 flex flex-wrap gap-1.5 empty:hidden">
            {event.checkIn === "open" && <span className="rounded-full bg-gold-soft px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-gold-deep">Check-in open</span>}
            {manage && event.audience !== "everyone" && <span className="rounded-full bg-mist px-2.5 py-0.5 text-[11px] text-ink-soft">{AUDIENCE_LABEL[event.audience]}</span>}
            {event.isHost && event.attendance !== undefined && <span className="rounded-full bg-mist px-2.5 py-0.5 text-[11px] text-ink-soft">{event.attendance} checked in</span>}
          </div>
        </div>
        {event.attended ? (
          <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-success">
            <CheckCircleIcon className="h-5 w-5" aria-hidden />
            Attended
          </span>
        ) : (
          <ChevronRightIcon className="h-5 w-5 shrink-0 text-muted" aria-hidden />
        )}
      </Link>
    </li>
  );
}

function Group({ title, events, manage }) {
  if (!events.length) return null;
  return (
    <section className="overflow-hidden rounded-[30px] border border-line bg-paper">
      <h2 className="flex items-baseline gap-2 border-b border-line px-5 py-4 text-xs font-semibold uppercase tracking-[0.18em] text-ink-soft">
        {title}
        <span className="font-normal tracking-normal text-muted">{events.length}</span>
      </h2>
      <ul className="divide-y divide-line">
        {events.map((e) => (
          <EventRow key={e.id} event={e} manage={manage} />
        ))}
      </ul>
    </section>
  );
}

function Events() {
  const router = useRouter();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [off, setOff] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data: res } = await eventsAPI.list();
      setData(res.data);
    } catch (err) {
      if (isFeatureOff(err)) setOff(true);
      else setError(errorMessage(err, "Couldn't load events."));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (off) return <FeatureOff what="Events" />;

  const now = Date.now();
  const events = data?.events || [];
  const upcoming = events.filter((e) => new Date(e.endsAt).getTime() >= now);
  const past = events.filter((e) => new Date(e.endsAt).getTime() < now).reverse();
  const manage = Boolean(data?.can.manage);

  return (
    <>
      <Hero eyebrow={data?.semester ? `Events · ${data.semester.label}` : "Events"} title="Events" description="Scan the code on the screen at an event to check in. Points count automatically." width="max-w-4xl">
        {manage && data?.semester && <Button variant="gold" size="sm" onClick={() => setCreating(true)}>New event</Button>}
      </Hero>
      <div className="mx-auto w-full max-w-4xl flex-1 space-y-5 px-5 py-5 sm:px-8 sm:py-8">
        <Notice tone="error">{error}</Notice>
        {!data ? (
          !error && <Spinner />
        ) : !data.semester ? (
          <EmptyState title="No events yet" description={manage ? "Ask the points chair to set up this semester, then add events here." : "Events for this semester will show up here."} />
        ) : !events.length ? (
          <EmptyState title="No events yet" description={manage ? "Create the first event of the semester." : "Events for this semester will show up here."} action={manage ? <Button onClick={() => setCreating(true)}>New event</Button> : null} />
        ) : (
          <>
            <Group title="Upcoming" events={upcoming} manage={manage} />
            <Group title="Past" events={past} manage={manage} />
          </>
        )}
      </div>
      {creating && (
        <EventEditor
          categories={data.categories}
          onClose={() => setCreating(false)}
          onSaved={(id) => {
            setCreating(false);
            router.push(`/events/${id}`);
          }}
        />
      )}
    </>
  );
}

export default function EventsPage() {
  return (
    <ProtectedRoute>
      <Events />
    </ProtectedRoute>
  );
}
