"use client";

import { useState } from "react";
import { permissionsAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Notice from "@/components/ui/Notice";
import GroupEditor from "./GroupEditor";
import { card, keyText, nameOf, sectionTitle } from "./permissionText";

const SHOWN_MEMBERS = 6;

function memberLine(group, byId) {
  if (!group.members.length) return "No members picked yet.";
  const names = group.members.map((id) => (byId.has(id) ? nameOf(byId.get(id)) : "Former member"));
  const rest = names.length - SHOWN_MEMBERS;
  return `${names.slice(0, SHOWN_MEMBERS).join(", ")}${rest > 0 ? ` and ${rest} more` : ""}`;
}

function GroupCard({ group, byId, onEdit }) {
  return (
    <li className={`${card} space-y-3`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className={sectionTitle}>{group.name}</h3>
          {group.description && <p className="mt-1 text-sm text-ink-soft">{group.description}</p>}
        </div>
        <Button size="sm" variant="outline" onClick={onEdit}>Edit</Button>
      </div>
      {group.permissions.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {group.permissions.map((key) => (
            <li key={key} className={`${keyText} rounded-full border border-line bg-mist px-2.5 py-1 text-ink-soft`}>{key}</li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">No permissions yet.</p>
      )}
      <p className="text-sm text-ink-soft">
        <span className="text-muted">Members: </span>
        {memberLine(group, byId)}
      </p>
      {group.directorships.length > 0 && (
        <p className="text-sm text-ink-soft">
          <span className="text-muted">Also anyone whose directorships include: </span>
          {group.directorships.join(", ")}
        </p>
      )}
    </li>
  );
}

export default function GroupsTab({ registry, groups, people, onGroups }) {
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const byId = new Map(people.map((p) => [String(p.id), p]));
  const taken = new Set(groups.map((g) => g.name.trim().toLowerCase()));
  const missing = registry.suggested.filter((s) => !taken.has(s.name.toLowerCase()));
  const suggestedNames = new Set(registry.suggested.map((s) => s.name.toLowerCase()));
  const emptySuggested = groups.some((g) => suggestedNames.has(g.name.toLowerCase()) && !g.members.length && !g.directorships.length);

  const createSuggested = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const { data } = await permissionsAPI.createSuggested();
      onGroups(data.data);
      setNotice({ tone: "success", text: `Created ${missing.map((s) => s.name).join(" and ")}.` });
    } catch (err) {
      setNotice({ tone: "error", text: errorMessage(err, "Couldn't create the suggested groups.") });
    } finally {
      setBusy(false);
    }
  };

  const saved = (next, message) => {
    onGroups(next);
    setEditing(null);
    setNotice({ tone: "success", text: message });
  };

  return (
    <div className="space-y-5">
      <section className={`${card} flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between`}>
        <div className="min-w-0">
          <h2 className={sectionTitle}>Groups</h2>
          <p className="mt-1 max-w-2xl text-sm text-ink-soft">
            A group gives its members extra permissions on top of their role. Access only ever adds up, admins already have everything, and pledges never get rush or pledge ed access.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {missing.length > 0 && (
            <Button size="sm" variant="outline" onClick={createSuggested} disabled={busy}>
              {busy ? "Creating..." : "Create suggested groups"}
            </Button>
          )}
          <Button size="sm" onClick={() => setEditing("new")}>New group</Button>
        </div>
      </section>
      {notice && <Notice tone={notice.tone}>{notice.text}</Notice>}
      {(missing.length > 0 || emptySuggested) && (
        <Notice>
          Suggested groups start empty: {registry.suggested.map((s) => s.name).join(" and ")}. Confirm with the VP Membership who does what before adding anyone.
        </Notice>
      )}
      {groups.length ? (
        <ul className="grid gap-5 lg:grid-cols-2">
          {groups.map((group) => (
            <GroupCard key={group.id} group={group} byId={byId} onEdit={() => setEditing(group)} />
          ))}
        </ul>
      ) : (
        <EmptyState title="No groups yet" description="Make one for each directorship that needs more than a brother can do." />
      )}
      {editing && (
        <GroupEditor
          registry={registry}
          people={people}
          group={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
    </div>
  );
}
