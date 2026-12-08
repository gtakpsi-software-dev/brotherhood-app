"use client";

import { useCallback, useEffect, useState } from "react";
import { permissionsAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";
import { card, sectionTitle, whenText } from "./permissionText";

const added = (before = [], after = []) => after.filter((x) => !before.includes(x));
const names = (members = []) => members.map((m) => m.name);

const listLine = (label, items) => (items.length ? `${label}: ${items.join(", ")}` : null);

const groupLines = (before, after) => {
  if (!before) return [listLine("Permissions", after.permissions), listLine("Members", names(after.members)), listLine("Directorships", after.directorships)];
  if (!after) return [listLine("Had permissions", before.permissions), listLine("Had members", names(before.members))];
  const ids = (g) => g.members.map((m) => m.id);
  const nameById = new Map([...before.members, ...after.members].map((m) => [m.id, m.name]));
  return [
    before.name !== after.name && `Renamed from ${before.name}`,
    before.description !== after.description && "Description changed",
    listLine("Added permissions", added(before.permissions, after.permissions)),
    listLine("Removed permissions", added(after.permissions, before.permissions)),
    listLine("Added members", added(ids(before), ids(after)).map((id) => nameById.get(id))),
    listLine("Removed members", added(ids(after), ids(before)).map((id) => nameById.get(id))),
    before.directorships.join("|") !== after.directorships.join("|") &&
      `Directorships: ${before.directorships.join(", ") || "none"} → ${after.directorships.join(", ") || "none"}`,
  ];
};

const roleName = (state) => (state.owner ? "owner" : state.role);

const describe = (entry) => {
  if (entry.action === "role.set") {
    return { title: `${entry.actor} changed ${entry.targetName} from ${roleName(entry.before)} to ${roleName(entry.after)}`, lines: [] };
  }
  const verb = { "group.create": "created", "group.update": "edited", "group.delete": "deleted" }[entry.action];
  return { title: `${entry.actor} ${verb} the ${entry.targetName} group`, lines: groupLines(entry.before, entry.after).filter(Boolean) };
};

export default function AuditTab() {
  const [entries, setEntries] = useState(null);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (before) => {
    setBusy(true);
    setError("");
    try {
      const { data } = await permissionsAPI.audit(before);
      setEntries((current) => (before ? [...(current || []), ...data.data.entries] : data.data.entries));
      setMore(data.data.more);
    } catch (err) {
      setError(errorMessage(err, "Couldn't load the audit log."));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (!entries) return error ? <Notice tone="error">{error}</Notice> : <Spinner />;
  if (!entries.length) return <EmptyState title="No changes yet" description="Every group and admin change shows up here." />;

  return (
    <section className={`${card} space-y-4`}>
      <h2 className={sectionTitle}>Audit log</h2>
      <ol className="divide-y divide-line overflow-hidden rounded-[22px] border border-line">
        {entries.map((entry) => {
          const { title, lines } = describe(entry);
          return (
            <li key={entry.id} className="px-4 py-3">
              <p className="text-sm text-ink">{title}</p>
              <p className="text-xs text-muted">{whenText(entry.createdAt)}</p>
              {lines.length > 0 && (
                <ul className="mt-1.5 space-y-0.5 text-xs text-ink-soft">
                  {lines.map((line) => (
                    <li key={line} className="break-words">{line}</li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ol>
      <Notice tone="error">{error}</Notice>
      {more && (
        <div className="flex justify-center">
          <Button size="sm" variant="outline" onClick={() => load(entries[entries.length - 1].id)} disabled={busy}>
            {busy ? "Loading..." : "Load older"}
          </Button>
        </div>
      )}
    </section>
  );
}
