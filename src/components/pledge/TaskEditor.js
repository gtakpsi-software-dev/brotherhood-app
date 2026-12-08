"use client";

import { useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { pledgeProgramAPI } from "@/lib/pledgeProgramApi";
import { errorMessage } from "@/lib/feedbackFormat";
import ChoiceGroup from "@/components/feedback/ChoiceGroup";
import Button from "@/components/ui/Button";
import { Input, Label, Select, Textarea } from "@/components/ui/Field";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";
import GroupsEditor from "./GroupsEditor";
import PledgeChecklist from "./PledgeChecklist";
import { SUBMISSION_LABEL, fromLocalInput, sub, toLocalInput } from "./programText";

const AUDIENCES = [
  { value: "all", label: "Every pledge" },
  { value: "selected", label: "Some pledges" },
  { value: "groups", label: "Groups or pairs" },
];

const initial = (task) => ({
  title: task?.title || "",
  brief: task?.brief || "",
  links: task?.links || [],
  dueAt: toLocalInput(task?.dueAt),
  submission: task?.submission || "none",
  points: task?.points ?? "",
  audience: task?.audience || "all",
  pledgeIds: task?.pledgeIds || [],
  groups: task?.groups || [],
  groupSubmission: Boolean(task?.groupSubmission),
});

export default function TaskEditor({ task, pledges, onClose, onSaved }) {
  const [form, setForm] = useState(() => initial(task));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const setLink = (index, patch) => set({ links: form.links.map((l, i) => (i === index ? { ...l, ...patch } : l)) });

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    const body = {
      title: form.title.trim(),
      brief: form.brief,
      links: form.links.filter((l) => l.url.trim()).map((l) => ({ label: l.label.trim(), url: l.url.trim() })),
      dueAt: fromLocalInput(form.dueAt),
      submission: form.submission,
      points: form.points === "" ? null : Number(form.points),
      audience: form.audience,
      pledgeIds: form.audience === "selected" ? form.pledgeIds : [],
      groups: form.audience === "groups" ? form.groups.filter((g) => g.pledgeIds.length).map((g) => ({ ...(g.id && { id: g.id }), name: g.name.trim() || "Group", pledgeIds: g.pledgeIds })) : [],
      groupSubmission: form.audience === "groups" && form.groupSubmission,
    };
    try {
      const { data } = task ? await pledgeProgramAPI.updateTask(task.id, body) : await pledgeProgramAPI.createTask(body);
      onSaved(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't save this task."));
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={task ? "Edit task" : "New task"} size="wide">
      <form onSubmit={save} className="space-y-5 p-5 sm:p-6">
        <div>
          <Label htmlFor="task-title">Title</Label>
          <Input id="task-title" value={form.title} onChange={(e) => set({ title: e.target.value })} maxLength={120} placeholder="Paddle task 3: personal brand" disabled={busy} />
        </div>
        <div>
          <Label htmlFor="task-brief" hint="Links like https://… become clickable">Brief</Label>
          <Textarea id="task-brief" rows={6} maxLength={8000} value={form.brief} onChange={(e) => set({ brief: e.target.value })} placeholder={"Objectives, instructions and the reflection prompt.\n\nUse [label](https://…) for a named link."} disabled={busy} />
        </div>
        <div className="space-y-2">
          <p className={sub}>Links</p>
          {form.links.map((link, i) => (
            <div key={i} className="flex flex-col gap-2 sm:flex-row">
              <Input aria-label="Link label" value={link.label} onChange={(e) => setLink(i, { label: e.target.value })} placeholder="Label" maxLength={80} className="sm:w-48" disabled={busy} />
              <div className="flex flex-1 gap-2">
                <Input aria-label="Link address" type="url" value={link.url} onChange={(e) => setLink(i, { url: e.target.value })} placeholder="https://" disabled={busy} />
                <button type="button" onClick={() => set({ links: form.links.filter((_, j) => j !== i) })} className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-muted hover:bg-mist" aria-label="Remove link">
                  <XMarkIcon className="h-5 w-5" aria-hidden />
                </button>
              </div>
            </div>
          ))}
          {form.links.length < 10 && (
            <Button size="sm" variant="ghost" onClick={() => set({ links: [...form.links, { label: "", url: "" }] })} disabled={busy}>Add link</Button>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="task-due">Due</Label>
            <Input id="task-due" type="datetime-local" value={form.dueAt} onChange={(e) => set({ dueAt: e.target.value })} disabled={busy} />
          </div>
          <div>
            <Label htmlFor="task-submission">Hand in</Label>
            <Select id="task-submission" value={form.submission} onChange={(e) => set({ submission: e.target.value })} disabled={busy}>
              {Object.entries(SUBMISSION_LABEL).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="task-points" hint="Optional">Points</Label>
            <Input id="task-points" type="number" inputMode="numeric" min={0} step={1} value={form.points} onChange={(e) => set({ points: e.target.value })} disabled={busy} />
          </div>
        </div>
        <div className="space-y-3">
          <p id="task-audience" className={sub}>Who it&apos;s for</p>
          <ChoiceGroup labelId="task-audience" options={AUDIENCES} value={form.audience} onChange={(audience) => set({ audience })} className="flex-col sm:flex-row" />
          {form.audience === "selected" && <PledgeChecklist id="task-pledges" people={pledges} value={form.pledgeIds} onChange={(pledgeIds) => set({ pledgeIds })} disabled={busy} />}
          {form.audience === "groups" && (
            <>
              <GroupsEditor people={pledges} groups={form.groups} onChange={(groups) => set({ groups })} disabled={busy} />
              <label className="flex items-start gap-3 text-sm text-ink">
                <input type="checkbox" checked={form.groupSubmission} onChange={(e) => set({ groupSubmission: e.target.checked })} disabled={busy} className="mt-0.5 h-4 w-4 accent-navy" />
                <span>
                  One hand-in per group
                  <span className="block text-xs text-muted">Otherwise each pledge hands in their own, and sees who they&apos;re grouped with.</span>
                </span>
              </label>
            </>
          )}
        </div>
        {form.points !== "" && Number(form.points) > 0 && (
          <p className="text-xs text-muted">Points go to each pledge when their hand-in is approved{form.submission === "none" ? " (or when they mark it done)" : ""}, if a points semester is active.</p>
        )}
        <Notice tone="error">{error}</Notice>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button type="submit" disabled={busy || !form.title.trim()}>{busy ? "Saving…" : task ? "Save" : "Create task"}</Button>
        </div>
      </form>
    </Modal>
  );
}
