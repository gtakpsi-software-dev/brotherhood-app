"use client";

import { useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import { Label, Select } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import { TAG_COLORS } from "./bidcomText";
import LabelListEditor, { toItems, withKeys } from "./LabelListEditor";
import { card, keyFor, sectionTitle, upperKey } from "./seasonText";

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

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const sorting = {
        columns: withKeys(columns, upperKey),
        tags: withKeys(tags, keyFor, (t) => ({ color: t.color })),
        brothersCanView,
      };
      const { data } = await rushAPI.updateSeason(season.id, { sorting });
      onSaved(data.data, "Saved the sorting board settings.");
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the sorting board settings."));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={`${card} space-y-8`}>
      <section className="space-y-3">
        <div>
          <h3 className={sectionTitle}>Columns</h3>
          <p className="mt-1 text-xs text-muted">New rushees land in the first column. Keys never change once saved, so renaming is safe. A column with cards in it can&apos;t be removed.</p>
        </div>
        <LabelListEditor idPrefix="column" noun="Column" items={columns} onChange={setColumns} min={2} max={12} maxLength={40} disabled={busy} />
      </section>
      <section className="space-y-3">
        <div>
          <h3 className={sectionTitle}>Tags</h3>
          <p className="mt-1 text-xs text-muted">Bid committee can put these on cards, like &ldquo;Legacy&rdquo; or &ldquo;Needs PIS follow-up&rdquo;.</p>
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
      <section className="space-y-2">
        <h3 className={sectionTitle}>Who sees the board</h3>
        <label className="flex min-h-11 items-center gap-3 text-sm text-ink">
          <input type="checkbox" checked={brothersCanView} onChange={(e) => setBrothersCanView(e.target.checked)} disabled={busy} className="h-5 w-5 accent-navy" />
          Every brother can see a read-only board (blind fields stay hidden, notes stay with bid committee)
        </label>
      </section>
      <Notice tone="error">{error}</Notice>
      <div className="flex justify-end">
        <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Save board settings"}</Button>
      </div>
    </form>
  );
}
