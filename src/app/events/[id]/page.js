"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CheckCircleIcon, QrCodeIcon } from "@heroicons/react/24/outline";
import { eventsAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import Hero from "@/components/feedback/Hero";
import EventEditor from "@/components/points/EventEditor";
import FeatureOff from "@/components/points/FeatureOff";
import Roster from "@/components/points/Roster";
import { AUDIENCE_LABEL, CHECKIN_LABEL, eventDay, eventTime, eventWhen, formatPoints, isFeatureOff } from "@/components/points/pointsText";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

function Fact({ label, children }) {
  return (
    <div className="px-5 py-3">
      <dt className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">{label}</dt>
      <dd className="mt-0.5 text-ink">{children}</dd>
    </div>
  );
}

function EventDetail() {
  const { id } = useParams();
  const router = useRouter();
  const [event, setEvent] = useState(null);
  const [error, setError] = useState("");
  const [state, setState] = useState("loading");
  const [editing, setEditing] = useState(null);
  const [count, setCount] = useState(null);

  const load = useCallback(async () => {
    try {
      const { data } = await eventsAPI.get(id);
      setEvent(data.data);
      setState("ready");
    } catch (err) {
      setState(isFeatureOff(err) ? "off" : err.response?.status === 404 ? "missing" : "error");
      setError(errorMessage(err, "Couldn't load this event."));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const edit = async () => {
    setError("");
    try {
      const { data } = await eventsAPI.list(event.semesterId);
      setEditing(data.data.categories);
    } catch (err) {
      setError(errorMessage(err, "Couldn't open the editor."));
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete ${event.name}?`)) return;
    try {
      await eventsAPI.remove(event.id);
      router.push("/events");
    } catch (err) {
      setError(errorMessage(err, "Couldn't delete the event."));
    }
  };

  if (state === "off") return <FeatureOff what="Events" />;
  if (state === "missing") {
    return (
      <div className="mx-auto w-full max-w-2xl flex-1 px-5 py-16 sm:px-8">
        <EmptyState title="Event not found" description="It may have been deleted, or it isn't for you." action={<Button href="/events" variant="outline">All events</Button>} />
      </div>
    );
  }
  if (!event) return state === "error" ? <Notice tone="error" className="m-5">{error}</Notice> : <Spinner className="flex-1" />;

  return (
    <>
      <Hero eyebrow={`Events · ${eventDay(event.startsAt)}`} title={event.name} width="max-w-4xl">
        {event.isHost && (
          <div className="flex flex-wrap gap-2">
            <Button href={`/events/${event.id}/screen`} variant="gold" size="sm">
              <QrCodeIcon className="h-4 w-4" aria-hidden />
              Check-in screen
            </Button>
            {event.canManage && <Button variant="light" size="sm" onClick={edit}>Edit</Button>}
          </div>
        )}
      </Hero>
      <div className="mx-auto w-full max-w-4xl flex-1 space-y-5 px-5 py-5 sm:px-8 sm:py-8">
        <Notice tone="error">{error}</Notice>
        <div className={`flex items-center gap-3 rounded-[24px] border px-5 py-4 ${event.attended ? "border-success/30 bg-success/5" : "border-line bg-paper"}`}>
          {event.attended ? (
            <>
              <CheckCircleIcon className="h-7 w-7 shrink-0 text-success" aria-hidden />
              <p className="text-ink">
                You checked in at {eventTime(event.attended.at)}
                {event.attended.late && " (late)"}.
              </p>
            </>
          ) : (
            <p className="text-ink-soft">
              {event.checkIn === "open"
                ? "Check-in is open. Scan the code on the screen with your phone camera."
                : event.checkIn === "early"
                  ? `Check-in opens ${eventDay(event.checkInOpensAt)} at ${eventTime(event.checkInOpensAt)}.`
                  : "Check-in has closed. If you were there, ask a host to mark you present."}
            </p>
          )}
        </div>
        <dl className="grid divide-y divide-line overflow-hidden rounded-[30px] border border-line bg-paper sm:grid-cols-2 sm:divide-y-0">
          <Fact label="When">{eventWhen(event)}</Fact>
          <Fact label="Where">{event.location || "—"}</Fact>
          <Fact label="Points">
            {formatPoints(event.points)}
            {event.category && <span className="text-muted"> · {event.category}</span>}
          </Fact>
          <Fact label="Check-in">
            {CHECKIN_LABEL[event.checkIn]}
            <span className="block text-xs text-muted">
              {eventTime(event.checkInOpensAt)}–{eventTime(event.checkInClosesAt)}
              {eventDay(event.checkInClosesAt) !== eventDay(event.checkInOpensAt) && ` ${eventDay(event.checkInClosesAt)}`}
            </span>
          </Fact>
          {event.isHost && <Fact label="For">{AUDIENCE_LABEL[event.audience]}</Fact>}
          {event.isHost && <Fact label="Hosts">{event.hostNames?.length ? event.hostNames.join(", ") : "Event managers"}</Fact>}
        </dl>
        {event.isHost && <Roster eventId={event.id} onCount={setCount} />}
        {event.canManage && (
          <div className="flex justify-end">
            <Button variant="ghost" size="sm" onClick={remove} disabled={count > 0} title={count > 0 ? "Unmark everyone first" : undefined} className="text-danger">
              Delete event
            </Button>
          </div>
        )}
      </div>
      {editing && (
        <EventEditor
          event={event}
          categories={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </>
  );
}

export default function EventPage() {
  return (
    <ProtectedRoute>
      <EventDetail />
    </ProtectedRoute>
  );
}
