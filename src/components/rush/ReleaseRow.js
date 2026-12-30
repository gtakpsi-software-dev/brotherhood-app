"use client";

import { useState } from "react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { errorMessage } from "@/lib/feedbackFormat";
import { formatWhen } from "@/lib/zonedTime";
import Button from "@/components/ui/Button";
import Notice from "@/components/ui/Notice";

export default function ReleaseRow({ season, title, releasedAt, text, call, onSaved }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const released = Boolean(releasedAt);

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      const { data } = await call(!released);
      onSaved(data.data, released ? text.hidden : text.released);
    } catch (err) {
      setError(errorMessage(err, "Couldn't change the release."));
      setBusy(false);
    }
  };

  return (
    <li className="space-y-3 rounded-[22px] border border-line bg-mist/50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-sm uppercase tracking-[0.1em] text-ink">{title}</p>
          {released ? (
            <p className="mt-0.5 flex items-center gap-1 text-sm text-success">
              <CheckCircleIcon className="h-4 w-4" aria-hidden />
              {text.on || "Released"} {formatWhen(releasedAt, season.timezone)}
            </p>
          ) : (
            <p className="mt-0.5 text-sm text-muted">{text.off || "Not released"}</p>
          )}
        </div>
        {!confirming && (
          <Button size="sm" variant={released ? "ghost" : "outline"} onClick={() => setConfirming(true)}>
            {released ? text.undo || "Unrelease" : text.action}
          </Button>
        )}
      </div>
      {confirming && (
        <div className="space-y-2 rounded-2xl border border-gold/40 bg-paper p-3">
          <p className="text-sm text-ink-soft">
            {released ? text.confirmHide : text.confirm}
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setConfirming(false)} disabled={busy}>Cancel</Button>
            <Button size="sm" variant={released ? "danger" : "primary"} onClick={run} disabled={busy}>
              {busy ? "Saving..." : released ? text.undo || "Unrelease" : text.go || "Release"}
            </Button>
          </div>
        </div>
      )}
      <Notice tone="error">{error}</Notice>
    </li>
  );
}
