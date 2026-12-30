"use client";

import { useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import { Textarea } from "@/components/ui/Field";
import { inviteStatus, stageOf } from "./inviteText";
import useAutoGrow from "./useAutoGrow";

export function InviteChip({ stage, mark, short = false, brief = false }) {
  const status = inviteStatus(mark);
  let label = short ? `${stageOf(stage).short}: ${status.label}` : status.label;
  if (brief) label = status.label.replace(/^\w+ · (\w)/, (m, first) => first.toUpperCase());
  return <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs ${status.className}`}>{label}</span>;
}

export function InviteRead({ stage, mark }) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <InviteChip stage={stage} mark={mark} />
        {mark.by && <span className="text-xs text-muted">Marked by {mark.by.name}</span>}
      </div>
      {mark.reason && <p className="whitespace-pre-line text-sm leading-relaxed text-ink-soft">{mark.reason}</p>}
    </div>
  );
}

export default function InviteMark({ stage, code, mark, onSaved, compact = false, multiline = false }) {
  const [reason, setReason] = useState(mark.reason);
  const grow = useAutoGrow(reason, multiline);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const info = stageOf(stage);
  const inputId = `reason-${stage}-${code}`;
  const [explaining, setExplaining] = useState(!compact || Boolean(mark.reason));

  const save = async (changes) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await rushAPI.markInvite(stage, code, { invited: mark.invited, reason: reason.trim(), ...changes });
      onSaved(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the invite."));
    } finally {
      setBusy(false);
    }
  };

  const saveReason = () => {
    if (reason.trim() !== mark.reason) save({});
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={mark.invited}
          aria-label={`${info.label} for ${code}`}
          onClick={() => save({ invited: !mark.invited })}
          disabled={busy}
          className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-3 text-sm transition-colors disabled:opacity-60 ${
            mark.invited ? "border-navy bg-navy text-paper" : "border-line bg-paper text-ink-soft hover:border-navy/40"
          }`}
        >
          <span aria-hidden className={`relative h-5 w-9 rounded-full ${mark.invited ? "bg-gold" : "bg-line"}`}>
            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-paper shadow transition-all ${mark.invited ? "left-[1.125rem]" : "left-0.5"}`} />
          </span>
          {mark.invited ? "Invited" : "Invite"}
        </button>
        {(!compact || mark.marked) && <InviteChip stage={stage} mark={mark} brief={compact} />}
        {!explaining && (
          <button type="button" onClick={() => setExplaining(true)} className="hit ml-auto min-h-10 px-1 text-sm text-ink-soft underline underline-offset-4">
            Add reason
          </button>
        )}
        {!compact && mark.by && <span className="text-xs text-muted">Marked by {mark.by.name}</span>}
      </div>
      {explaining && (
        <div>
          <label htmlFor={inputId} className="sr-only">{info.question}</label>
          {multiline ? (
            <Textarea ref={grow} id={inputId} rows={2} value={reason} onChange={(e) => setReason(e.target.value)} onBlur={saveReason} maxLength={1000} placeholder={info.question} disabled={busy} />
          ) : (
            <input
              id={inputId}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              onBlur={saveReason}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              maxLength={1000}
              placeholder={compact ? "Reason (optional)" : info.question}
              disabled={busy}
              className="h-10 w-full rounded-full border border-line bg-paper px-4 text-base text-ink placeholder:text-muted/80 focus:border-navy focus:outline-none focus:ring-2 focus:ring-gold-bright/30 sm:text-sm"
            />
          )}
        </div>
      )}
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    </div>
  );
}
