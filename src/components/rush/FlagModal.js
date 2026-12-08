"use client";

import { useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ChoiceGroup from "@/components/feedback/ChoiceGroup";
import Button from "@/components/ui/Button";
import { Label, Textarea } from "@/components/ui/Field";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";
import { FLAG_REASONS } from "./bidcomText";

const NOTE_MAX = 500;

export default function FlagModal({ comment, onClose, onFlagged }) {
  const [reason, setReason] = useState("vague");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await rushAPI.flagComment(comment.id, { reason, note: note.trim() });
      onFlagged(comment.id, data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't flag the comment."));
      setBusy(false);
    }
  };

  return (
    <Modal open={Boolean(comment)} onClose={onClose} title="Ask for a revision">
      <form onSubmit={submit} className="space-y-4 p-5 sm:p-6">
        <p className="text-sm text-ink-soft">
          {comment.author.name} sees a banner with your reason and note, not your name. They can edit the comment until it&apos;s revised or you dismiss the flag.
        </p>
        <ChoiceGroup label="Reason" options={FLAG_REASONS} value={reason} onChange={setReason} className="flex-wrap" optionClassName="min-w-[40%]" />
        <div>
          <Label htmlFor="flag-note" hint={`${note.length}/${NOTE_MAX}`}>Note for the author</Label>
          <Textarea id="flag-note" rows={3} maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What would make this comment useful?" disabled={busy} />
        </div>
        <Notice tone="error">{error}</Notice>
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" className="flex-[2]" disabled={busy}>{busy ? "Sending..." : "Send to author"}</Button>
        </div>
      </form>
    </Modal>
  );
}
