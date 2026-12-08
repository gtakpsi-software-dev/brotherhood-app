"use client";

import { useState } from "react";
import { CheckCircleIcon, NoSymbolIcon } from "@heroicons/react/24/solid";
import { permissionsAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";
import PersonSearch from "./PersonSearch";
import { byArea, card, keyText, sectionTitle, sourceText } from "./permissionText";

function Row({ permission, row }) {
  const icon = row.granted ? (
    <CheckCircleIcon className="h-5 w-5 text-success" aria-label="Has it" />
  ) : row.blocked ? (
    <NoSymbolIcon className="h-5 w-5 text-danger" aria-label="Blocked" />
  ) : (
    <span className="block h-5 w-5 rounded-full border border-line" aria-label="Does not have it" />
  );
  return (
    <li className={`flex gap-3 px-4 py-3 ${row.granted || row.blocked ? "" : "opacity-60"}`}>
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0">
        <p className="text-sm text-ink">{permission.label}</p>
        <p className={keyText}>{permission.key}</p>
        {row.sources.length > 0 && (
          <p className="mt-1 text-xs text-ink-soft">
            {row.blocked ? "Granted by " : "From "}
            {row.sources.map(sourceText).join(", ")}
          </p>
        )}
        {row.blocked && <p className="mt-0.5 text-xs text-danger">Blocked: pledges never get this.</p>}
      </div>
    </li>
  );
}

export default function PreviewTab({ registry, people }) {
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const pick = async (person) => {
    setLoading(true);
    setError("");
    try {
      const { data } = await permissionsAPI.preview(person.id);
      setPreview(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't load that preview."));
    } finally {
      setLoading(false);
    }
  };

  const rows = new Map((preview?.permissions || []).map((r) => [r.key, r]));
  const count = (preview?.permissions || []).filter((r) => r.granted).length;

  return (
    <div className="space-y-5">
      <section className={`${card} space-y-3`}>
        <div>
          <h2 className={sectionTitle}>Preview as</h2>
          <p className="mt-1 text-sm text-ink-soft">Pick a member to see what they can do and where each permission comes from.</p>
        </div>
        <PersonSearch id="preview-search" label="Member" people={people} action="Preview" onPick={pick} />
      </section>
      <Notice tone="error">{error}</Notice>
      {loading && <Spinner />}
      {preview && !loading && (
        <section className={`${card} space-y-4`}>
          <div>
            <h2 className={sectionTitle}>{preview.user.name}</h2>
            <p className="mt-1 text-sm text-ink-soft">
              {preview.user.owner ? "Owner" : preview.user.role.charAt(0).toUpperCase() + preview.user.role.slice(1)} · {count} of {registry.permissions.length} permissions
              {preview.user.directorships.length > 0 && ` · Directorships: ${preview.user.directorships.join(", ")}`}
            </p>
          </div>
          {!preview.user.isActive && <Notice tone="error">Their access is removed, so they have nothing right now.</Notice>}
          {preview.user.owner && <Notice>Owners also have the owner tools: features, permissions and admins.</Notice>}
          {byArea(registry).map((area) => (
            <div key={area.key}>
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-ink-soft">{area.label}</p>
              <ul className="divide-y divide-line overflow-hidden rounded-[22px] border border-line">
                {area.permissions.map((p) => rows.has(p.key) && <Row key={p.key} permission={p} row={rows.get(p.key)} />)}
              </ul>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
