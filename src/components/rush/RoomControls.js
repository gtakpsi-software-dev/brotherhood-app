"use client";

import { useState } from "react";
import { CheckCircleIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import { PillSelect } from "@/components/ui/Field";
import { discussedFor, groupOf } from "./useBidcomRoom";
import { kindsFor, voteHeading } from "./quickVoteText";
import { timeIn } from "./rushFormat";

export default function RoomControls({ season, code, room, onRoom }) {
  const [group, setGroup] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");

  const done = discussedFor(room, code);
  if (!room?.meeting || (!done && !room.canMark)) return null;
  const acting = room.myGroup || group || room.meeting.groups[0]?.n;
  const pickGroup = room.canManage && !room.myGroup && room.meeting.groups.length > 1;
  const openVote = room.votes.find((v) => v.status === "open" && v.group === acting);
  const canUndo = done && (room.canManage || (room.isLead && room.myGroup === done.group));
  const mine = groupOf(room, room.myGroup);
  const kinds = kindsFor(room);
  const actingGroup = groupOf(room, acting);
  const lead = actingGroup?.lead;

  const run = async (key, call, fallback) => {
    setBusy(key);
    setError("");
    try {
      const { data } = await call();
      onRoom(data.data);
      return true;
    } catch (err) {
      setError(errorMessage(err, fallback));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const start = (kind) => run(kind, () => rushAPI.startQuickVote({ code, kind }), "Couldn't start the vote.");

  return (
    <section className="space-y-3 rounded-[28px] border border-navy/15 bg-paper p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-sm uppercase tracking-[0.18em] text-ink">Tonight · {room.stages?.find((s) => s.key === room.stage)?.label || room.stage}</h2>
        <span className="text-xs text-muted">{mine ? `${mine.label}${mine.room ? ` · ${mine.room}` : ""}` : "Not in a group"}</span>
      </div>
      {done && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-success/30 bg-success/10 px-3 py-2">
          <p className="flex items-center gap-1.5 text-sm text-success">
            <CheckCircleIcon className="h-4 w-4" aria-hidden />
            Discussed tonight by {done.groupLabel} at {timeIn(season, done.at)}
          </p>
          {canUndo && (
            <button type="button" disabled={Boolean(busy)} onClick={() => run("undo", () => rushAPI.undoDiscussed(code), "Couldn't undo.")} className="hit text-xs text-success underline underline-offset-4">
              Undo
            </button>
          )}
        </div>
      )}
      {room.canMark && (
        <div className="space-y-3 border-t border-line pt-3">
          {pickGroup && (
            <div className="flex items-center gap-2">
              <label htmlFor="acting-group" className="text-xs text-muted">Running for</label>
              <PillSelect id="acting-group" value={acting} onChange={(e) => setGroup(Number(e.target.value))}>
                {room.meeting.groups.map((g) => (
                  <option key={g.n} value={g.n}>{g.label}</option>
                ))}
              </PillSelect>
            </div>
          )}
          {openVote ? (
            <p className="rounded-2xl bg-gold-soft/60 px-3 py-2 text-sm text-gold-deep">
              Voting on {openVote.code}: {voteHeading(openVote)} · {openVote.votesIn} of {openVote.eligible} in
            </p>
          ) : (
            room.canStart && kinds.length > 0 && (
              <>
                <p className="text-xs uppercase tracking-[0.12em] text-muted">Start a blind vote</p>
                <div className={`grid gap-2 ${kinds.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
                  {kinds.map((k) => (
                    <button
                      key={k.key}
                      type="button"
                      disabled={Boolean(busy) || Boolean(done && done.group !== acting)}
                      onClick={() => start(k.key)}
                      className="flex min-h-14 flex-col items-center justify-center rounded-2xl border border-navy/30 px-2 text-center text-sm font-semibold leading-tight text-navy transition-colors hover:bg-navy hover:text-paper disabled:opacity-50"
                    >
                      {busy === k.key ? "Starting..." : k.label}
                      <span className="mt-0.5 text-[0.7rem] font-normal opacity-70">{k.hint}</span>
                    </button>
                  ))}
                </div>
              </>
            )
          )}
          {!room.canStart && !openVote && lead && (
            <p className="text-sm text-muted">
              {lead.name} leads {actingGroup.label}, so they start its votes.
            </p>
          )}
          {!done && (
            <Button size="sm" className="w-full" disabled={Boolean(busy) || Boolean(openVote && openVote.code === code)} onClick={() => run("done", () => rushAPI.markDiscussed(code, pickGroup ? acting : undefined), "Couldn't mark discussed.")}>
              {busy === "done" ? "Saving..." : "Done · mark discussed"}
            </Button>
          )}
        </div>
      )}
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    </section>
  );
}
