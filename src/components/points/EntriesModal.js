"use client";

import { useCallback, useEffect, useState } from "react";
import { pointsAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Field";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";
import EntryList from "./EntryList";
import { differenceTone, eventDay, formatPoints, newBatchId, signed } from "./pointsText";

const heading = "border-b border-line px-5 py-3 text-xs font-semibold uppercase tracking-[0.18em] text-ink-soft";

function SetTotal({ semesterId, member, current, onDone }) {
  const [total, setTotal] = useState("");
  const [reason, setReason] = useState("");
  const [batchId] = useState(newBatchId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await pointsAPI.setTotal({ semesterId, userId: member.id, total: Number(total), reason, batchId });
      onDone();
    } catch (err) {
      setError(errorMessage(err, "Couldn't set the total."));
      setBusy(false);
    }
  };

  const diff = total === "" ? null : Number(total) - current;

  return (
    <form onSubmit={submit} className="space-y-3 px-5 py-4">
      <Notice tone="error">{error}</Notice>
      <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
        <div>
          <Label htmlFor="set-total" hint={diff !== null && !Number.isNaN(diff) ? signed(diff) : null}>New total</Label>
          <Input id="set-total" type="number" inputMode="decimal" step="any" value={total} onChange={(e) => setTotal(e.target.value)} required />
        </div>
        <div>
          <Label htmlFor="set-total-reason">Reason</Label>
          <Input id="set-total-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="e.g. Matches the spreadsheet" required />
        </div>
      </div>
      <p className="text-xs text-muted">Adds one adjustment for the difference, filed under Other.</p>
      <Button type="submit" size="sm" disabled={busy || total === "" || !reason.trim()}>Set total</Button>
    </form>
  );
}

export default function EntriesModal({ semesterId, member, column, canManage, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [setting, setSetting] = useState(false);
  const categoryKey = column?.key || null;

  const load = useCallback(async () => {
    try {
      const { data: res } = await pointsAPI.member(semesterId, member.id, categoryKey);
      setData(res.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't load their points."));
    }
  }, [semesterId, member.id, categoryKey]);

  useEffect(() => {
    load();
  }, [load]);

  const changed = () => {
    setSetting(false);
    load();
    onChanged();
  };

  const title = column ? `${member.name} · ${column.label}` : member.name;

  return (
    <Modal open onClose={onClose} title={title} size="wide">
      {!data ? (
        error ? <Notice tone="error" className="m-5">{error}</Notice> : <Spinner />
      ) : (
        <div className="pb-4">
          <div className="grid grid-cols-3 divide-x divide-line border-b border-line text-center">
            {column ? (
              <div className="col-span-3 px-4 py-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">{column.label}</p>
                <p className="font-display text-3xl tabular-nums text-navy">{formatPoints(data.cell)}</p>
                {column.cap !== null && column.cap !== undefined && <p className="text-xs text-gold-deep">Capped at {formatPoints(column.cap)}</p>}
              </div>
            ) : (
              [
                ["Total", formatPoints(data.total), "text-navy"],
                ["Needed", formatPoints(data.needed), "text-ink-soft"],
                ["Difference", data.difference === null ? "—" : signed(data.difference), differenceTone(data.difference)],
              ].map(([label, value, tone]) => (
                <div key={label} className="px-3 py-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">{label}</p>
                  <p className={`font-display text-2xl tabular-nums ${tone}`}>{value}</p>
                </div>
              ))
            )}
          </div>
          <Notice tone="error" className="mx-5 mt-4">{error}</Notice>

          <h3 className={heading}>Events attended · {data.attended.length}</h3>
          {data.attended.length ? (
            <ul className="divide-y divide-line">
              {data.attended.map((a) => (
                <li key={a.eventId} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-ink">{a.name}</p>
                    <p className="text-xs text-muted">
                      {eventDay(a.startsAt)} · {a.category} · {a.method === "qr" ? "Scanned" : "Marked"}
                      {a.late && " · Late"}
                    </p>
                  </div>
                  <span className="shrink-0 font-display tabular-nums text-navy">{signed(a.points)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-4 text-sm text-muted">None.</p>
          )}

          <h3 className={heading}>Adjustments · {data.entries.length}</h3>
          <EntryList entries={data.entries} canManage={canManage} onChanged={changed} />

          {canManage && !column && (
            <div className="border-t border-line">
              {setting ? (
                <SetTotal semesterId={semesterId} member={member} current={data.total} onDone={changed} />
              ) : (
                <div className="px-5 pt-4">
                  <Button size="sm" variant="outline" onClick={() => setSetting(true)}>Set total</Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
