"use client";

import Link from "next/link";
import { groupOf } from "./useBidcomRoom";

const stageLabel = (room) => room.stages.find((s) => s.key === room.meeting.stage)?.label || "";

export default function TonightBanner({ room }) {
  if (!room) return null;
  if (!room.meeting) {
    if (!room.canManage) return null;
    return (
      <p className="rounded-[22px] border border-dashed border-line bg-paper px-4 py-3 text-sm text-ink-soft">
        No rooms set up for tonight.{" "}
        <Link href="/rush/bidcom/rooms" className="hit font-semibold text-navy underline underline-offset-4">Set up rooms</Link>
      </p>
    );
  }
  const mine = groupOf(room, room.myGroup);
  const others = room.meeting.groups.filter((g) => g.n !== room.myGroup);
  return (
    <section className="space-y-1.5 rounded-[22px] border border-navy/15 bg-navy px-4 py-3 text-paper">
      <div className="flex items-center justify-between gap-3">
        <p className="font-display text-xs uppercase tracking-[0.18em] text-gold-light">Tonight · {stageLabel(room)}</p>
        <Link href="/rush/bidcom/rooms" className="hit text-xs text-paper/80 underline underline-offset-4">Rooms</Link>
      </div>
      {mine ? (
        <p className="text-sm">
          You&apos;re in <span className="font-semibold">{mine.label}</span>
          {mine.room && ` · ${mine.room}`}
          {room.isLead ? " · you lead" : mine.lead ? ` · led by ${mine.lead.name}` : ""}
          {room.isScribe && " · you scribe"}
          <span className="block text-xs text-paper/70">
            {room.myGroup === 2 ? "Bottom of the list up" : "Top of the list down"}
            {others.map((g) => ` · ${g.label}${g.room ? ` in ${g.room}` : ""}`).join("")}
          </span>
        </p>
      ) : (
        <p className="text-sm">
          {room.meeting.groups.map((g) => `${g.label}${g.room ? ` in ${g.room}` : ""}${g.lead ? `, led by ${g.lead.name}` : ""}`).join(" · ")}
        </p>
      )}
    </section>
  );
}
