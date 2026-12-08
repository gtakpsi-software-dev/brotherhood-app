"use client";

import { useState } from "react";
import { permissionsAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Field";
import Modal from "@/components/ui/Modal";
import Notice from "@/components/ui/Notice";
import MemberPicker from "@/components/rush/MemberPicker";
import { byArea, keyText, splitList } from "./permissionText";

function Checklist({ registry, value, onChange, disabled }) {
  const toggle = (key) => onChange(value.includes(key) ? value.filter((k) => k !== key) : [...value, key]);
  return (
    <fieldset className="space-y-4">
      <legend className="mb-1.5 text-sm text-ink-soft">Permissions</legend>
      {byArea(registry, (p) => p.grantable).map((area) => (
        <div key={area.key}>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-ink-soft">{area.label}</p>
          <ul className="divide-y divide-line overflow-hidden rounded-[22px] border border-line">
            {area.permissions.map((p) => (
              <li key={p.key}>
                <label className="flex min-h-12 cursor-pointer items-start gap-3 px-4 py-3 hover:bg-mist/60">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 shrink-0 accent-navy"
                    checked={value.includes(p.key)}
                    onChange={() => toggle(p.key)}
                    disabled={disabled}
                  />
                  <span className="min-w-0">
                    <span className="block text-sm text-ink">{p.label}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className={keyText}>{p.key}</span>
                      {p.neverPledge && <span className="text-[11px] text-muted">Never pledges</span>}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <p className="text-xs text-muted">
        Every brother can already see, comment on and check in rushees. Bid committee and sorting access come from each season&apos;s bid committee.
      </p>
    </fieldset>
  );
}

export default function GroupEditor({ registry, people, group, onClose, onSaved }) {
  const [name, setName] = useState(group?.name || "");
  const [description, setDescription] = useState(group?.description || "");
  const [permissions, setPermissions] = useState(group?.permissions || []);
  const [members, setMembers] = useState(group?.members || []);
  const [directorships, setDirectorships] = useState((group?.directorships || []).join(", "));
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");

  const run = async (request, message, fallback) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await request();
      onSaved(data.data, message);
    } catch (err) {
      setError(errorMessage(err, fallback));
      setBusy(false);
    }
  };

  const save = (e) => {
    e.preventDefault();
    const body = { name, description, permissions, members, directorships: splitList(directorships) };
    run(
      () => (group ? permissionsAPI.updateGroup(group.id, body) : permissionsAPI.createGroup(body)),
      group ? `Saved ${name.trim()}.` : `Created ${name.trim()}.`,
      "Couldn't save that group."
    );
  };

  const remove = () => run(() => permissionsAPI.deleteGroup(group.id), `Deleted ${group.name}.`, "Couldn't delete that group.");

  return (
    <Modal open onClose={onClose} title={group ? `Edit ${group.name}` : "New group"} size="wide">
      <form onSubmit={save} className="space-y-5 p-5 sm:p-6">
        <div>
          <Label htmlFor="group-name">Name</Label>
          <Input id="group-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required disabled={busy} />
        </div>
        <div>
          <Label htmlFor="group-description" hint="Optional">Description</Label>
          <Textarea id="group-description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} disabled={busy} />
        </div>
        <Checklist registry={registry} value={permissions} onChange={setPermissions} disabled={busy} />
        <MemberPicker
          id="group-members"
          label="Members"
          hint={`${members.length} picked`}
          people={people}
          value={members}
          onChange={setMembers}
          disabled={busy}
        />
        <div>
          <Label htmlFor="group-directorships" hint="Optional">Also everyone whose directorships include</Label>
          <Input
            id="group-directorships"
            value={directorships}
            onChange={(e) => setDirectorships(e.target.value)}
            placeholder="Rush Director, Recruitment Chair"
            disabled={busy}
          />
          <p className="mt-1.5 text-xs text-muted">
            Separate names with commas. Matching ignores case and extra spaces. Few profiles list directorships yet, so pick members by hand too.
          </p>
        </div>
        <Notice tone="error">{error}</Notice>
        {confirmDelete ? (
          <div className="space-y-2 rounded-2xl border border-danger/30 bg-danger/5 p-3">
            <p className="text-sm text-ink-soft">Delete {group.name}? Its members lose these permissions within 30 seconds.</p>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setConfirmDelete(false)} disabled={busy}>Cancel</Button>
              <Button size="sm" variant="danger" onClick={remove} disabled={busy}>{busy ? "Deleting..." : "Delete group"}</Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            {group ? (
              <Button size="sm" variant="ghost" className="text-danger hover:bg-danger/5" onClick={() => setConfirmDelete(true)} disabled={busy}>
                Delete group
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
              <Button size="sm" type="submit" disabled={busy}>{busy ? "Saving..." : "Save group"}</Button>
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
