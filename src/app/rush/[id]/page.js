"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { ChevronLeftIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import CommentForm from "@/components/rush/CommentForm";
import CommentList from "@/components/rush/CommentList";
import { Bidcom } from "@/components/rush/FloorNotes";
import LiveGate from "@/components/rush/LiveGate";
import RusheePhoto from "@/components/rush/RusheePhoto";
import ScoreAverages from "@/components/rush/ScoreAverages";
import { markCommented } from "@/components/rush/rushStore";
import { fullName, whenIn } from "@/components/rush/rushFormat";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const NOT_FOUND = 404;
const heading = "font-display text-sm uppercase tracking-[0.18em] text-ink";

function Facts({ season, rushee, attendance }) {
  const facts = [rushee.major, rushee.classYear && `${rushee.classYear} year`].filter(Boolean);
  const contact = [rushee.email, rushee.phone, rushee.housing].filter(Boolean);
  return (
    <div className="space-y-3">
      {facts.length > 0 && <p className="text-base text-ink-soft">{facts.join(" · ")}</p>}
      <ul className="flex flex-wrap gap-1.5">
        {season.nights.map((night) => {
          const here = attendance.some((a) => a.nightId === night.id);
          return (
            <li key={night.id} className={`rounded-full border px-3 py-1 text-xs ${here ? "border-navy bg-navy text-paper" : "border-line bg-paper text-muted"}`}>
              {night.name}{here ? " · here" : ""}
            </li>
          );
        })}
      </ul>
      {rushee.pisStartsAt && <p className="text-sm text-ink-soft">PIS: {whenIn(season, rushee.pisStartsAt)}</p>}
      {contact.length > 0 && (
        <div className="rounded-2xl border border-gold/40 bg-gold-soft/50 px-4 py-3 text-sm text-ink-soft">
          <p className="text-xs uppercase tracking-[0.12em] text-gold-deep">Rush admins only</p>
          {rushee.email && <p className="mt-1 break-all">{rushee.email}</p>}
          {rushee.phone && <p>{rushee.phone}</p>}
          {rushee.housing && <p>{rushee.housing}</p>}
        </div>
      )}
    </div>
  );
}

function CommentsSection({ live, data, onSaved }) {
  const { season, commentNight, can } = live;
  const { rushee, comments, othersHidden, visibility, scores, bidcom } = data;
  const mine = commentNight ? comments.find((c) => c.mine && c.nightId === commentNight.id) || null : null;
  const flagged = comments.filter((c) => c.mine && c.flag && c.id !== mine?.id);
  useEffect(() => {
    const target = window.location.hash.slice(1);
    if (target.startsWith("revise-")) document.getElementById(target)?.scrollIntoView({ block: "start" });
  }, []);
  const nightOf = (id) => season.nights.find((n) => n.id === id) || { id, name: "Earlier night", commentClosesAt: null };
  const hiddenNote =
    othersHidden && visibility === "afterOwn"
      ? `Other brothers' comments show up once you've commented on ${rushee.firstName}.`
      : othersHidden
        ? "Only your own comments are shown this season."
        : "";

  return (
    <div className="space-y-6">
      {can("rush.comment") &&
        flagged.map((comment) => (
          <div key={comment.id} id={`revise-${comment.id}`} className="scroll-mt-24">
            <CommentForm
              season={season}
              night={nightOf(comment.nightId)}
              rusheeId={rushee.id}
              firstName={rushee.firstName}
              lastName={rushee.lastName}
              existing={comment}
              flag={comment.flag}
              onSaved={onSaved}
            />
          </div>
        ))}
      {can("rush.comment") &&
        (commentNight ? (
          <CommentForm
            key={`${rushee.id}-${commentNight.id}`}
            season={season}
            night={commentNight}
            rusheeId={rushee.id}
            firstName={rushee.firstName}
            lastName={rushee.lastName}
            existing={mine}
            flag={mine?.flag || null}
            onSaved={onSaved}
          />
        ) : (
          <Notice>Comments are closed right now. They open when a rush night starts.</Notice>
        ))}
      {bidcom && (
        <section className="space-y-4">
          <h2 className={heading}>Bid committee notes</h2>
          <Bidcom notes={data} />
        </section>
      )}
      <section className="space-y-3">
        <h2 className={heading}>Comments</h2>
        <ScoreAverages scores={scores} />
        {hiddenNote && <p className="text-sm text-muted">{hiddenNote}</p>}
        {comments.length ? (
          <CommentList season={season} comments={comments} />
        ) : (
          !hiddenNote && <p className="text-sm text-muted">No comments yet.</p>
        )}
      </section>
    </div>
  );
}

const BACK = {
  me: { href: "/rush/me", label: "Back to my comments" },
  rushees: { href: "/rush", label: "Back to rushees" },
};

function RusheeBody({ live }) {
  const { id } = useParams();
  const back = BACK[useSearchParams().get("from")] || BACK.rushees;
  const { season } = live;
  const [state, setState] = useState({ loading: true, data: null, error: "", missing: false });

  const load = useCallback(() => {
    rushAPI
      .rushee(id)
      .then(({ data }) => setState({ loading: false, data: data.data, error: "", missing: false }))
      .catch((err) =>
        setState({ loading: false, data: null, missing: err.response?.status === NOT_FOUND, error: errorMessage(err, "Couldn't load this rushee.") })
      );
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const saved = (comment) => {
    markCommented(season.id, id, comment.nightId);
    setState((current) => ({
      ...current,
      data: { ...current.data, comments: [...current.data.comments.filter((c) => c.id !== comment.id), comment] },
    }));
    load();
  };

  const { loading, data, error, missing } = state;
  if (loading) return <Spinner className="flex-1" />;
  if (!data) {
    return (
      <div className="mx-auto w-full max-w-xl flex-1 px-5 py-12">
        <EmptyState
          title={missing ? "Rushee not found" : "Couldn't load"}
          description={missing ? "They may have withdrawn from rush." : error}
          action={<Button href={back.href} variant="outline">{back.label}</Button>}
        />
      </div>
    );
  }

  const { rushee, attendance } = data;
  return (
    <div className="mx-auto w-full max-w-xl flex-1 px-4 pb-10 pt-3 sm:px-6 sm:pt-6">
      <Link href={back.href} className="hit -ml-1 inline-flex min-h-10 items-center gap-1 text-sm text-ink-soft">
        <ChevronLeftIcon className="h-4 w-4" aria-hidden />
        {back.label}
      </Link>
      <div className="relative mt-2 overflow-hidden rounded-[28px]">
        <RusheePhoto rushee={rushee} eager className="aspect-[4/3] w-full text-6xl" />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-navy-deep/90 via-navy-deep/50 to-transparent px-5 pb-4 pt-16 text-paper">
          <h1 className="font-display text-2xl uppercase leading-tight tracking-[0.08em]">{fullName(rushee)}</h1>
          {rushee.pronouns && <p className="mt-0.5 text-sm text-paper/85">{rushee.pronouns}</p>}
        </div>
        {rushee.rushNumber && (
          <span className="absolute right-3 top-3 rounded-full bg-paper/90 px-3 py-1 font-display text-sm tracking-[0.08em] text-navy">
            #{rushee.rushNumber}
          </span>
        )}
      </div>
      <div className="mt-4">
        <Facts season={season} rushee={rushee} attendance={attendance} />
      </div>
      <div className="mt-6">
        <CommentsSection live={live} data={data} onSaved={saved} />
      </div>
    </div>
  );
}

export default function RusheePage() {
  return (
    <ProtectedRoute role="brother">
      <LiveGate>{(live) => <RusheeBody live={live} />}</LiveGate>
    </ProtectedRoute>
  );
}
