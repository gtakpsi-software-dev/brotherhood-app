"use client";

import { useRef } from "react";
import { ArrowDownIcon, ArrowUpIcon } from "@heroicons/react/24/outline";
import Button from "@/components/ui/Button";
import { Input, Label } from "@/components/ui/Field";

export const toItems = (list) => list.map((item) => ({ ...item, uid: item.key, saved: true }));

export const withKeys = (items, makeKey, fields = () => ({})) => {
  const taken = new Set(items.filter((i) => i.saved).map((i) => i.key));
  return items.map((item) => {
    const key = item.saved ? item.key : makeKey(item.label, taken);
    taken.add(key);
    return { key, label: item.label.trim(), ...fields(item) };
  });
};

const iconButton = "flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-paper hover:text-navy disabled:opacity-30";

export default function LabelListEditor({ idPrefix, noun, items, onChange, min = 1, max = 12, maxLength = 60, disabled, extra, locked = () => false, fresh = {} }) {
  const next = useRef(0);
  const update = (uid, changes) => onChange(items.map((i) => (i.uid === uid ? { ...i, ...changes } : i)));
  const move = (index, step) => {
    const copy = [...items];
    [copy[index], copy[index + step]] = [copy[index + step], copy[index]];
    onChange(copy);
  };
  const add = () => {
    next.current += 1;
    onChange([...items, { uid: `${idPrefix}-new-${next.current}`, key: "", label: "", saved: false, ...fresh }]);
  };

  return (
    <div className="space-y-3">
      <ul className="space-y-2.5">
        {items.map((item, index) => {
          const why = locked(item);
          return (
            <li key={item.uid} className="flex flex-wrap items-end gap-2 rounded-[22px] border border-line bg-mist/50 p-3 sm:flex-nowrap">
              <div className="min-w-0 flex-1 basis-48">
                <Label htmlFor={`${idPrefix}-${item.uid}`} hint={item.saved ? `Key: ${item.key}` : "New"}>{noun} {index + 1}</Label>
                <Input id={`${idPrefix}-${item.uid}`} value={item.label} onChange={(e) => update(item.uid, { label: e.target.value })} maxLength={maxLength} required disabled={disabled} />
              </div>
              {extra && extra(item, (changes) => update(item.uid, changes))}
              <div className="flex items-center gap-0.5 pb-0.5">
                <button type="button" className={iconButton} onClick={() => move(index, -1)} disabled={disabled || index === 0} aria-label={`Move ${item.label || noun} up`}>
                  <ArrowUpIcon className="h-4 w-4" aria-hidden />
                </button>
                <button type="button" className={iconButton} onClick={() => move(index, 1)} disabled={disabled || index === items.length - 1} aria-label={`Move ${item.label || noun} down`}>
                  <ArrowDownIcon className="h-4 w-4" aria-hidden />
                </button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-danger hover:bg-danger/5"
                  onClick={() => onChange(items.filter((i) => i.uid !== item.uid))}
                  disabled={disabled || items.length <= min || Boolean(why)}
                  title={why || undefined}
                >
                  Remove
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      <Button size="sm" variant="outline" onClick={add} disabled={disabled || items.length >= max}>Add {noun.toLowerCase()}</Button>
    </div>
  );
}
