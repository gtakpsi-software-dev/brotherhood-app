"use client";

import Link from "next/link";
import InviteMark, { InviteRead } from "./InviteMark";
import { INVITE_STAGES } from "./inviteText";

export default function InviteCard({ code, invites, canWrite, onSaved, stages = INVITE_STAGES.map((s) => s.key) }) {
  return (
    <section className="space-y-4 rounded-[28px] border border-line bg-paper p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-display text-sm uppercase tracking-[0.18em] text-ink">Invites</h2>
        <Link href="/rush/bidcom/invites" className="hit text-xs text-ink-soft underline underline-offset-4">
          All invites
        </Link>
      </div>
      {INVITE_STAGES.filter((stage) => stages.includes(stage.key)).map((stage) => (
        <div key={stage.key} className="space-y-2">
          <p className="text-xs uppercase tracking-[0.12em] text-muted">{stage.label}</p>
          {canWrite ? (
            <InviteMark key={invites[stage.key].reason} stage={stage.key} code={code} mark={invites[stage.key]} onSaved={onSaved} />
          ) : (
            <InviteRead stage={stage.key} mark={invites[stage.key]} />
          )}
        </div>
      ))}
      <p className="text-xs text-muted">Rushees see nothing until a bid committee chair or admin publishes. The reason stays with bid committee.</p>
    </section>
  );
}
