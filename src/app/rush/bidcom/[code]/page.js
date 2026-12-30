"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronLeftIcon, FlagIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import BlindPhoto from "@/components/rush/BlindPhoto";
import CriteriaCard from "@/components/rush/CriteriaCard";
import QuickVoteDock from "@/components/rush/QuickVoteDock";
import RoomControls from "@/components/rush/RoomControls";
import StageSummary from "@/components/rush/StageSummary";
import useBidcomRoom from "@/components/rush/useBidcomRoom";
import FlagModal from "@/components/rush/FlagModal";
import IneligibleChip from "@/components/rush/IneligibleChip";
import InviteCard from "@/components/rush/InviteCard";
import LiveGate from "@/components/rush/LiveGate";
import PisReview from "@/components/rush/PisReview";
import RatingChips from "@/components/rush/RatingChips";
import { columnLabel, displayName, facts, reasonLabel } from "@/components/rush/bidcomText";
import { whenIn } from "@/components/rush/rushFormat";
import usePoll from "@/components/rush/usePoll";
import useShowNames from "@/components/rush/useShowNames";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const POLL_MS = 1000;
const NOT_FOUND = 404;
const BIDCOM_ONLY = { title: "Bid committee only", description: "This workspace is for this season's bid committee and admins." };
const FLAG_TONE = {
  open: "border-gold/50 bg-gold-soft text-gold-deep",
  revised: "border-success/30 bg-success/10 text-success",
  dismissed: "border-line bg-mist text-muted",
};
const FLAG_STATUS = { open: "Waiting on author", revised: "Revised", dismissed: "Dismissed" };
const panel = "rounded-[28px] border border-line bg-paper p-4 sm:p-5";
const heading = "font-display text-sm uppercase tracking-[0.18em] text-ink";

function useReview(code, roomStage) {
  const [review, setReview] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [error, setError] = useState("");
  const rev = useRef(undefined);
  const skew = useRef(0);
  const busy = useRef(false);
  const seenStage = useRef(null);
  const wantedStage = useRef(roomStage);

  useEffect(() => {
    wantedStage.current = roomStage;
  }, [roomStage]);

  const apply = useCallback((next) => {
    rev.current = next.rev;
    seenStage.current = next.currentStage;
    skew.current = new Date(next.now).getTime() - Date.now();
    setNow(Date.now() + skew.current);
    setReview(next);
  }, []);

  const poll = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const restage = wantedStage.current && wantedStage.current !== seenStage.current;
      const { data } = await rushAPI.review(code, restage ? undefined : rev.current);
      if (data.data.unchanged) {
        skew.current = new Date(data.data.now).getTime() - Date.now();
        setNow(Date.now() + skew.current);
      } else apply(data.data);
      setError("");
    } catch (err) {
      setError(errorMessage(err, "Lost connection. Retrying..."));
    } finally {
      busy.current = false;
    }
  }, [code, apply]);

  useEffect(() => {
    poll();
  }, [poll]);
  usePoll(poll, POLL_MS);

  const patch = useCallback((change) => setReview((current) => (current ? { ...current, ...change } : current)), []);

  return { review, now, error, apply, patch };
}

function ReviewPanel({ season, code, room, blind, onRoom }) {
  const { review, now, error, apply, patch } = useReview(code, room?.stage);
  if (!review) return error ? <Notice tone="error">{error}</Notice> : <Spinner />;
  const canWrite = Boolean(room?.canWrite);
  const invite = review.stageInvite;
  const covered = review.sections.some((s) => s.stage === review.currentStage && s.invite === invite);
  const missing = invite && review.invites?.[invite] && !covered ? [invite] : [];
  return (
    <div className="space-y-4">
      <RoomControls season={season} code={code} room={room} onRoom={onRoom} />
      <StageSummary season={season} code={code} review={review} now={now} error={error} canWrite={canWrite} blind={blind} onReview={apply} onInvites={(invites) => patch({ invites })} />
      {missing.length > 0 && <InviteCard code={code} invites={review.invites} canWrite={canWrite} stages={missing} onSaved={(saved) => patch({ invites: saved.invites })} />}
    </div>
  );
}

function FlagRow({ flag, onDismiss, busy }) {
  return (
    <li className={`rounded-2xl border px-3 py-2 text-sm ${FLAG_TONE[flag.status]}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="min-w-0">
          <span className="font-semibold">{reasonLabel(flag.reason)}</span> · {FLAG_STATUS[flag.status]} · by {flag.flaggedBy.name}
        </p>
        {flag.status !== "dismissed" && (
          <button type="button" onClick={() => onDismiss(flag)} disabled={busy} className="hit text-xs underline underline-offset-4">
            Dismiss
          </button>
        )}
      </div>
      {flag.note && <p className="mt-0.5 text-ink-soft">&ldquo;{flag.note}&rdquo;</p>}
    </li>
  );
}

function CommentCard({ season, comment, onFlag, onDismiss, busy }) {
  const open = comment.flags.some((f) => f.status === "open");
  return (
    <li className="space-y-2.5 rounded-[24px] border border-line bg-paper p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate font-semibold text-ink">{comment.author.name}</p>
        <div className="flex shrink-0 items-center gap-1 text-xs text-muted">
          {whenIn(season, comment.editedAt || comment.createdAt)}
          {comment.editedAt && " · edited"}
          {!open && (
            <button type="button" onClick={() => onFlag(comment)} aria-label={`Flag ${comment.author.name}'s comment`} title="Flag this comment" className="hit -my-2 -mr-2 flex h-9 w-9 items-center justify-center rounded-full text-ink-soft hover:bg-mist">
              <FlagIcon className="h-4 w-4" aria-hidden />
            </button>
          )}
        </div>
      </div>
      <RatingChips rubric={season.rubric} ratings={comment.ratings} />
      <p className="whitespace-pre-line break-words text-[0.95rem] leading-relaxed text-ink-soft">{comment.text}</p>
      {comment.flags.length > 0 && (
        <ul className="space-y-1.5">
          {comment.flags.map((f) => (
            <FlagRow key={f.id} flag={f} onDismiss={onDismiss} busy={busy} />
          ))}
        </ul>
      )}
    </li>
  );
}

function Comments({ season, data, setData }) {
  const [flagging, setFlagging] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const countOf = (night) => data.comments.filter((c) => c.nightId === night.id).length;
  const shown = data.nights.filter((n) => n.visible && countOf(n));
  const locked = data.nights.filter((n) => !n.visible);

  const patchComment = (commentId, change) =>
    setData((current) => ({ ...current, comments: current.comments.map((c) => (c.id === commentId ? change(c) : c)) }));

  const flagged = (commentId, flag) => {
    patchComment(commentId, (c) => ({ ...c, flags: [...c.flags, flag] }));
    setFlagging(null);
  };

  const dismiss = async (flag) => {
    setBusy(true);
    setError("");
    try {
      const { data: res } = await rushAPI.dismissFlag(flag.id);
      setData((current) => ({
        ...current,
        comments: current.comments.map((c) => ({ ...c, flags: c.flags.map((f) => (f.id === flag.id ? res.data : f)) })),
      }));
    } catch (err) {
      setError(errorMessage(err, "Couldn't dismiss the flag."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-5">
      <div>
        <h2 className={heading}>Comments</h2>
        {data.cleaned && <p className="mt-1 text-xs text-muted">Names and pronouns are swapped out while this is blind.</p>}
      </div>
      <Notice tone="error">{error}</Notice>
      {shown.map((night) => {
        const items = data.comments.filter((c) => c.nightId === night.id);
        return (
          <div key={night.id} className="space-y-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-display text-xs uppercase tracking-[0.18em] text-muted">
                {night.name} · {items.length}
              </h3>
              {shown.length > 1 && <RatingChips rubric={season.rubric} ratings={data.nightAverages[night.id]} />}
            </div>
            <ul className="space-y-2.5">
              {items.map((c) => (
                <CommentCard key={c.id} season={season} comment={c} onFlag={setFlagging} onDismiss={dismiss} busy={busy} />
              ))}
            </ul>
          </div>
        );
      })}
      {!shown.length && <p className="text-sm text-muted">No comments to read yet.</p>}
      {locked.length > 0 && <p className="text-sm text-muted">Not released to bid committee yet: {locked.map((n) => n.name).join(", ")}.</p>}
      {flagging && <FlagModal comment={flagging} onClose={() => setFlagging(null)} onFlagged={flagged} />}
    </section>
  );
}

function Header({ season, data, stage, showNames, onToggleNames }) {
  const { rushee } = data;
  const eligible = { ...data.eligible, pis: stage === "open" || data.eligible.pis };
  const named = displayName(rushee) !== rushee.code;
  return (
    <section className={`${panel} space-y-4`}>
      <div className="flex items-start gap-4">
        <BlindPhoto rushee={rushee} revealed={data.revealed} eager className="h-24 w-20 rounded-[20px] text-xl" />
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-3xl leading-none tracking-[0.08em] text-navy">{rushee.code}</h1>
          {named && <p className="mt-1.5 text-lg font-semibold text-ink">{displayName(rushee)}</p>}
          {facts(rushee) && <p className="mt-0.5 text-sm text-muted">{facts(rushee)}</p>}
          <div className="mt-2 flex flex-wrap gap-1.5">
            <p className="inline-flex rounded-full bg-navy px-3 py-1 text-xs text-paper">{columnLabel(data.columns, data.column)}</p>
            <IneligibleChip eligible={eligible} />
          </div>
        </div>
        {data.canReveal && (
          <Button size="sm" variant={showNames ? "gold" : "outline"} onClick={onToggleNames} aria-pressed={showNames}>
            {showNames ? "Hide names" : "Show names"}
          </Button>
        )}
      </div>
      <ul className="flex flex-wrap gap-1.5">
        {season.nights.map((night) => {
          const here = data.attendedNights.includes(night.id);
          return (
            <li key={night.id} className={`rounded-full border px-3 py-1 text-xs ${here ? "border-navy bg-navy text-paper" : "border-line bg-paper text-muted"}`}>
              {night.name}{here ? " · here" : ""}
            </li>
          );
        })}
      </ul>
      <div className="space-y-1.5">
        <p className="text-xs uppercase tracking-[0.12em] text-muted">Average ratings</p>
        {Object.values(data.averages).some((v) => v !== null) ? (
          <RatingChips rubric={season.rubric} ratings={data.averages} />
        ) : (
          <p className="text-sm text-muted">No ratings in released comments yet.</p>
        )}
      </div>
    </section>
  );
}

function Review({ live }) {
  const { code } = useParams();
  const { season } = live;
  const [canReveal, setCanReveal] = useState(false);
  const [showNames, toggleNames] = useShowNames(canReveal);
  const [state, setState] = useState({ loading: true, data: null, error: "", missing: false });
  const setData = (change) => setState((current) => ({ ...current, data: change(current.data) }));
  const { room, apply } = useBidcomRoom();

  useEffect(() => {
    let cancelled = false;
    rushAPI
      .bidcomRushee(code, showNames)
      .then(({ data }) => {
        if (cancelled) return;
        setCanReveal(data.data.canReveal);
        setState({ loading: false, data: data.data, error: "", missing: false });
      })
      .catch((err) => !cancelled && setState({ loading: false, data: null, missing: err.response?.status === NOT_FOUND, error: errorMessage(err, "Couldn't load this rushee.") }));
    return () => {
      cancelled = true;
    };
  }, [code, showNames]);

  const { loading, data, error, missing } = state;
  if (loading) return <Spinner className="flex-1" />;
  if (!data) {
    return (
      <div className="mx-auto w-full max-w-xl flex-1 px-5 py-12">
        <EmptyState title={missing ? "Rushee not found" : "Couldn't load"} description={missing ? "They may have withdrawn from rush." : error} action={<Button href="/rush/bidcom" variant="outline">Bid committee</Button>} />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl flex-1 px-4 pb-12 pt-3 sm:px-8 sm:pt-6">
      <Link href="/rush/bidcom" className="hit -ml-1 inline-flex min-h-10 items-center gap-1 text-sm text-ink-soft">
        <ChevronLeftIcon className="h-4 w-4" aria-hidden />
        Back to bid committee
      </Link>
      <div className="mt-2 grid grid-cols-1 gap-5 lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:items-start lg:gap-6">
        <div className="lg:col-start-1 lg:row-start-1">
          <Header season={season} data={data} stage={room?.stage} showNames={showNames} onToggleNames={toggleNames} />
        </div>
        <div className="lg:sticky lg:top-[calc(var(--header-h)+1.5rem)] lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <ReviewPanel season={season} code={data.rushee.code} room={room} blind={(season.swapped || []).includes("pronouns")} onRoom={apply} />
        </div>
        <div className="space-y-5 lg:col-start-1 lg:row-start-2">
          <CriteriaCard seasonId={season.id} criteria={data.criteria} canEdit={data.canEditCriteria} />
          <PisReview pis={data.pis} season={season} />
          <Comments season={season} data={data} setData={setData} />
        </div>
      </div>
      <QuickVoteDock room={room} onRoom={apply} columns={data.columns} />
    </div>
  );
}

export default function BidcomRusheePage() {
  return (
    <ProtectedRoute role="brother">
      <LiveGate permission="rush.bidcom" denied={BIDCOM_ONLY}>{(live) => <Review live={live} />}</LiveGate>
    </ProtectedRoute>
  );
}
