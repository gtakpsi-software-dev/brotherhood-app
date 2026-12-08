"use client";

import { XMarkIcon } from "@heroicons/react/24/outline";
import Button from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Field";

const shuffle = (items) => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

export const autoPair = (ids) => {
  const order = shuffle(ids);
  const groups = [];
  for (let i = 0; i < order.length; i += 2) groups.push(order.slice(i, i + 2));
  if (groups.length > 1 && groups[groups.length - 1].length === 1) groups[groups.length - 2].push(...groups.pop());
  return groups.map((pledgeIds, i) => ({ name: `Pair ${i + 1}`, pledgeIds }));
};

export default function GroupsEditor({ people, groups, onChange, disabled }) {
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const used = new Set(groups.flatMap((g) => g.pledgeIds));
  const free = people.filter((p) => !used.has(p.id));
  const update = (index, patch) => onChange(groups.map((g, i) => (i === index ? { ...g, ...patch } : g)));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={disabled || people.length < 2} onClick={() => onChange(autoPair(people.map((p) => p.id)))}>
          Random pairs
        </Button>
        <Button size="sm" variant="ghost" disabled={disabled} onClick={() => onChange([...groups, { name: `Group ${groups.length + 1}`, pledgeIds: [] }])}>
          Add group
        </Button>
      </div>
      {free.length > 0 && groups.length > 0 && <p className="text-xs text-muted">{free.length} not in a group yet.</p>}
      <ul className="space-y-2">
        {groups.map((group, index) => (
          <li key={group.id || index} className="space-y-2 rounded-2xl border border-line p-3">
            <div className="flex items-center gap-2">
              <Input aria-label="Group name" value={group.name} maxLength={60} onChange={(e) => update(index, { name: e.target.value })} className="h-10! rounded-xl!" disabled={disabled} />
              <button type="button" disabled={disabled} onClick={() => onChange(groups.filter((_, i) => i !== index))} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted hover:bg-mist" aria-label={`Remove ${group.name}`}>
                <XMarkIcon className="h-5 w-5" aria-hidden />
              </button>
            </div>
            <ul className="flex flex-wrap gap-1.5">
              {group.pledgeIds.map((id) => (
                <li key={id} className="inline-flex items-center gap-1 rounded-full border border-line bg-mist py-1 pl-3 pr-1 text-sm text-ink">
                  {nameOf.get(id) || "Former pledge"}
                  <button type="button" disabled={disabled} onClick={() => update(index, { pledgeIds: group.pledgeIds.filter((v) => v !== id) })} className="flex h-7 w-7 items-center justify-center rounded-full text-muted hover:bg-paper" aria-label={`Remove ${nameOf.get(id) || "pledge"}`}>
                    <XMarkIcon className="h-4 w-4" aria-hidden />
                  </button>
                </li>
              ))}
              {free.length > 0 && (
                <li>
                  <Select aria-label={`Add a pledge to ${group.name}`} value="" disabled={disabled} onChange={(e) => e.target.value && update(index, { pledgeIds: [...group.pledgeIds, e.target.value] })} className="w-44">
                    <option value="">Add pledge…</option>
                    {free.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </Select>
                </li>
              )}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}
