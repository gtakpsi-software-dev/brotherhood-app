"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import Hero from "@/components/feedback/Hero";
import FlagBanner from "@/components/rush/FlagBanner";
import LiveGate from "@/components/rush/LiveGate";
import RatingChips from "@/components/rush/RatingChips";
import RusheePhoto from "@/components/rush/RusheePhoto";
import { byNight, fullName } from "@/components/rush/rushFormat";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

function MyComment({ season, comment }) {
  return (
    <li>
      <Link href={`/rush/${comment.rushee.id}`} className="flex gap-3 rounded-[24px] border border-line bg-paper p-3 active:bg-mist">
        <RusheePhoto rushee={comment.rushee} className="h-16 w-14 rounded-2xl text-sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1 truncate font-semibold text-ink">{fullName(comment.rushee)}</p>
            {comment.flag ? (
              <span className="shrink-0 text-xs text-gold-deep">Revise</span>
            ) : (
              comment.editable && <span className="shrink-0 text-xs text-success">Editable</span>
            )}
            <ChevronRightIcon className="h-4 w-4 shrink-0 text-muted" aria-hidden />
          </div>
          <p className="mt-0.5 line-clamp-2 text-sm text-ink-soft">{comment.text}</p>
          <div className="mt-2">
            <RatingChips rubric={season.rubric} ratings={comment.ratings} />
          </div>
        </div>
      </Link>
    </li>
  );
}

function Mine({ live }) {
  const { season } = live;
  const [state, setState] = useState({ loading: true, comments: [], error: "" });

  useEffect(() => {
    rushAPI
      .myComments()
      .then(({ data }) => setState({ loading: false, comments: data.data, error: "" }))
      .catch((err) => setState({ loading: false, comments: [], error: errorMessage(err, "Couldn't load your comments.") }));
  }, []);

  const { loading, comments, error } = state;
  let body;
  if (loading) body = <Spinner />;
  else if (error) body = <Notice tone="error">{error}</Notice>;
  else if (!comments.length) {
    body = <EmptyState title="No comments yet" description="Tap a rushee on the roster to rate them and write a comment." action={<Button href="/rush">Open roster</Button>} />;
  } else {
    body = (
      <div className="space-y-6">
        {byNight(season, comments).map((group) => (
          <section key={group.nightId} className="space-y-3">
            <h2 className="font-display text-xs uppercase tracking-[0.18em] text-muted">
              {group.name} · {group.items.length}
            </h2>
            <ul className="space-y-2.5">
              {group.items.map((c) => (
                <MyComment key={c.id} season={season} comment={c} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    );
  }

  return (
    <>
      <Hero eyebrow={`Rush · ${season.name}`} title="My comments" description={loading || error ? null : `${comments.length} this season`} width="max-w-2xl">
        <Button href="/rush" size="sm" variant="light">Roster</Button>
      </Hero>
      <div className="mx-auto w-full max-w-2xl flex-1 space-y-5 px-4 py-5 sm:px-8">
        {live.can("rush.comment") && <FlagBanner season={season} />}
        {body}
      </div>
    </>
  );
}

export default function MyCommentsPage() {
  return (
    <ProtectedRoute role="brother">
      <LiveGate>{(live) => <Mine live={live} />}</LiveGate>
    </ProtectedRoute>
  );
}
