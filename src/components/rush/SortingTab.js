"use client";

import { useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import { Label, Select } from "@/components/ui/Field";
import { TAG_COLORS } from "./bidcomText";
import LabelListEditor, { toItems, withKeys } from "./LabelListEditor";
import Fold from "./Fold";
import SaveBar from "./SaveBar";
import { card, keyFor, upperKey } from "./seasonText";

const COLORS = Object.keys(TAG_COLORS);

function ColorPick({ item, update, disabled }) {
  return (
    <div className="w-32">
      <Label htmlFor={`tag-color-${item.uid}`}>Color</Label>
      <Select id={`tag-color-${item.uid}`} value={item.color} onChange={(e) => update({ color: e.target.value })} disabled={disabled}>
        {COLORS.map((c) => (
          <option key={c} value={c}>{c[0].toUpperCase() + c.slice(1)}</option>
        ))}
      </Select>
    </div>
  );
}

export default function SortingTab({ season, onSaved }) {
  const [columns, setColumns] = useState(() => toItems(season.sorting.columns));
  const [tags, setTags] = useState(() => toItems(season.sorting.tags));
  const [brothersCanView, setBrothersCanView] = useState(season.sorting.brothersCanView);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const sorting = {
    columns: withKeys(columns, upperKey),
    tags: withKeys(tags, keyFor, (t) => ({ color: t.color })),
    brothersCanView,
  };
  const [saved] = useState(() => JSON.stringify(sorting));
  const dirty = JSON.stringify(sorting) !== saved;

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await rushAPI.updateSeason(season.id, { sorting });
      onSaved(data.data, "Saved the sorting board settings.");
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the sorting board settings."));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={`${card} space-y-6`}>
      <Fold title="Sorting board" summary={`${columns.map((c) => c.label || "New column").join(", ")}${tags.length ? ` · ${tags.length} ${tags.length === 1 ? "tag" : "tags"}` : ""}`} help="Columns, card tags and who can look." disabled={busy}>
        <div className="space-y-8">
          <section className="space-y-3">
            <div>
              <h4 className="text-sm font-semibold text-ink">Columns</h4>
              <p className="text-xs text-muted">New rushees land in the first column. A column with cards in it can&apos;t be removed.</p>
            </div>
            <LabelListEditor idPrefix="column" noun="Column" items={columns} onChange={setColumns} min={2} max={12} maxLength={40} disabled={busy} />
          </section>
          <section className="space-y-3">
            <div>
              <h4 className="text-sm font-semibold text-ink">Tags</h4>
              <p className="text-xs text-muted">Bid committee can put these on cards, like &ldquo;Legacy&rdquo; or &ldquo;Needs PIS follow-up&rdquo;.</p>
            </div>
            <LabelListEditor
              idPrefix="tag"
              noun="Tag"
              items={tags}
              onChange={setTags}
              min={0}
              max={20}
              maxLength={30}
              disabled={busy}
              fresh={{ color: "gray" }}
              extra={(item, update) => <ColorPick item={item} update={update} disabled={busy} />}
            />
          </section>
          <label className="flex min-h-11 items-center gap-3 text-sm text-ink">
            <input type="checkbox" checked={brothersCanView} onChange={(e) => setBrothersCanView(e.target.checked)} disabled={busy} className="h-5 w-5 shrink-0 accent-navy" />
            Every brother can look at the board. They can&apos;t move cards or see notes.
          </label>
        </div>
      </Fold>
      {(dirty || busy || error) && <SaveBar label="Save board" busy={busy} dirty={dirty} error={error} />}
    </form>
  );
}
