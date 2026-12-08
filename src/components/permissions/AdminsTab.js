"use client";

import { useState } from "react";
import { permissionsAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import Notice from "@/components/ui/Notice";
import PersonSearch from "./PersonSearch";
import { card, nameOf, sectionTitle } from "./permissionText";

function Confirm({ text, action, tone, busy, onCancel, onConfirm }) {
  return (
    <div className="mt-3 space-y-2 rounded-2xl border border-gold/40 bg-paper p-3">
      <p className="text-sm text-ink-soft">{text}</p>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>
        <Button size="sm" variant={tone} onClick={onConfirm} disabled={busy}>{busy ? "Saving..." : action}</Button>
      </div>
    </div>
  );
}

export default function AdminsTab({ people, selfId, onPeople }) {
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const active = people.filter((p) => p.isActive);
  const admins = active.filter((p) => p.role === "admin");
  const candidates = active.filter((p) => p.role === "brother" && p.registered);

  const apply = async () => {
    const { person, role } = pending;
    setBusy(true);
    setNotice(null);
    try {
      const { data } = await permissionsAPI.setRole(person.id, role);
      onPeople(people.map((p) => (String(p.id) === String(person.id) ? { ...p, role: data.data.role, owner: data.data.owner } : p)));
      setNotice({ tone: "success", text: role === "admin" ? `${nameOf(person)} is now an admin.` : `${nameOf(person)} is a brother again.` });
      setPending(null);
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err, "Couldn't change that role.") });
    } finally {
      setBusy(false);
    }
  };

  const isPending = (person, role) => pending && String(pending.person.id) === String(person.id) && pending.role === role;

  return (
    <div className="space-y-5">
      <section className={card}>
        <h2 className={sectionTitle}>Admins</h2>
        <p className="mt-1 max-w-2xl text-sm text-ink-soft">
          Admins can do everything except owner tools. Keep it to the president, the VP Membership and anyone else who truly needs it; give everyone else a group. Only you can add or remove admins.
        </p>
        <ul className="mt-4 divide-y divide-line overflow-hidden rounded-[22px] border border-line">
          {admins.map((person) => {
            const self = String(person.id) === String(selfId);
            return (
              <li key={person.id} className="px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm text-ink">
                      {nameOf(person)}
                      {self && <span className="text-xs text-muted">(you)</span>}
                      {person.owner && <span className="rounded-full bg-gold/20 px-2 py-0.5 text-[11px] uppercase tracking-[0.12em] text-ink">Owner</span>}
                    </p>
                    <p className="truncate text-xs text-muted">{person.email}</p>
                  </div>
                  {!isPending(person, "brother") && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="shrink-0 text-danger hover:bg-danger/5"
                      onClick={() => setPending({ person, role: "brother" })}
                      disabled={busy}
                      aria-label={`Remove ${nameOf(person)} as admin`}
                    >
                      Remove
                    </Button>
                  )}
                </div>
                {isPending(person, "brother") && (
                  <Confirm
                    text={`${nameOf(person)} goes back to brother${person.owner ? " and stops being an owner" : ""}. Groups they are in still apply.`}
                    action="Remove admin"
                    tone="danger"
                    busy={busy}
                    onCancel={() => setPending(null)}
                    onConfirm={apply}
                  />
                )}
              </li>
            );
          })}
        </ul>
      </section>
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
      <section className={`${card} space-y-3`}>
        <h2 className={sectionTitle}>Make someone an admin</h2>
        <PersonSearch id="promote-search" label="Brother" people={candidates} action="Make admin" onPick={(person) => setPending({ person, role: "admin" })} placeholder="Search signed-up brothers" />
        {pending?.role === "admin" && (
          <Confirm
            text={`${nameOf(pending.person)} gets every admin tool: People, roles, crossover, graduation, rush setup and every resume.`}
            action="Make admin"
            tone="primary"
            busy={busy}
            onCancel={() => setPending(null)}
            onConfirm={apply}
          />
        )}
      </section>
    </div>
  );
}
