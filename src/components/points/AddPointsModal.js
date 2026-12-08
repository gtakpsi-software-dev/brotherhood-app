"use client";

import { useState } from "react";
import { pointsAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import MemberPicker from "@/components/rush/MemberPicker";
import Button from "@/components/ui/Button";
import { Input, Label, Select } from "@/components/ui/Field";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";
import { formatPoints, newBatchId } from "./pointsText";

export function CategorySelect({ id, categories, value, onChange, disabled }) {
  return (
    <div>
      <Label htmlFor={id}>Category</Label>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
        <option value="">Other (no category)</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </Select>
    </div>
  );
}

const numberOrNull = (value) => (value === "" || Number.isNaN(Number(value)) ? null : Number(value));

export default function AddPointsModal({ mode, semesterId, people, categories, initial, onClose, onSaved }) {
  const directorship = mode === "directorship";
  const [userIds, setUserIds] = useState(initial?.userIds || []);
  const [categoryId, setCategoryId] = useState(initial?.categoryId || (directorship ? categories.find((c) => /directorship/i.test(c.name))?.id || "" : ""));
  const [points, setPoints] = useState("");
  const [title, setTitle] = useState("");
  const [multiplier, setMultiplier] = useState("");
  const [base, setBase] = useState("");
  const [reason, setReason] = useState("");
  const [batchId] = useState(newBatchId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const computed = numberOrNull(multiplier) !== null && numberOrNull(base) !== null ? Math.round(Number(multiplier) * Number(base) * 100) / 100 : null;
  const ready = userIds.length && (directorship ? title.trim() && computed : numberOrNull(points) && reason.trim());

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const body = { semesterId, batchId, kind: mode, userIds, categoryId: categoryId || null, reason: reason.trim() };
    if (directorship) body.directorship = { title: title.trim(), multiplier: Number(multiplier), base: Number(base) };
    else body.points = Number(points);
    try {
      const { data } = await pointsAPI.add(body);
      onSaved(`Added ${formatPoints(data.data.points)} to ${userIds.length} ${userIds.length === 1 ? "member" : "members"}.`);
    } catch (err) {
      setError(errorMessage(err, "Couldn't add those points."));
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={directorship ? "Directorship points" : "Add points"}>
      <form onSubmit={submit} className="space-y-4 p-5 sm:p-6">
        <Notice tone="error">{error}</Notice>
        <MemberPicker id="add-members" label="Members" hint={userIds.length > 1 ? `${userIds.length} people` : null} people={people} value={userIds} onChange={setUserIds} disabled={busy} />
        <CategorySelect id="add-category" categories={categories} value={categoryId} onChange={setCategoryId} disabled={busy} />
        {directorship ? (
          <>
            <div>
              <Label htmlFor="dir-title">Title</Label>
              <Input id="dir-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} placeholder="e.g. Director of Events" disabled={busy} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="dir-multiplier">Multiplier</Label>
                <Input id="dir-multiplier" type="number" inputMode="decimal" step="any" min="0" value={multiplier} onChange={(e) => setMultiplier(e.target.value)} disabled={busy} />
              </div>
              <div>
                <Label htmlFor="dir-base">Base points</Label>
                <Input id="dir-base" type="number" inputMode="decimal" step="any" value={base} onChange={(e) => setBase(e.target.value)} disabled={busy} />
              </div>
            </div>
            <p className="rounded-2xl bg-mist px-4 py-3 text-sm text-ink-soft">
              {computed === null ? "Points = multiplier × base." : <>Each member gets <strong className="text-navy">{formatPoints(computed)}</strong> points.</>}
            </p>
          </>
        ) : (
          <div>
            <Label htmlFor="add-points" hint="Negative takes points away">Points</Label>
            <Input id="add-points" type="number" inputMode="decimal" step="any" value={points} onChange={(e) => setPoints(e.target.value)} disabled={busy} />
          </div>
        )}
        <div>
          <Label htmlFor="add-reason" hint={directorship ? "Optional" : null}>Reason</Label>
          <Input id="add-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Shown to the member" disabled={busy} />
        </div>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy || !ready}>{busy ? "Adding…" : "Add points"}</Button>
        </div>
      </form>
    </Modal>
  );
}
