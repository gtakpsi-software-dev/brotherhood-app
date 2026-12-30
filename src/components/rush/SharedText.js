"use client";

import { useEffect, useRef, useState } from "react";
import { PencilSquareIcon } from "@heroicons/react/24/outline";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import useAutoGrow from "./useAutoGrow";

const SAVE_DELAY_MS = 600;
const VALUE_MAX = 5000;
const CONFLICT = 409;

const holderActive = (holder, now) => Boolean(holder && new Date(holder.until).getTime() > now);

const DISPLAY_LABEL = "font-display text-xs uppercase tracking-[0.16em] text-ink";

export default function SharedText({ id, label, labelClassName = DISPLAY_LABEL, hint, section, now, api, pick, onDoc, rows = 4, autoGrow = false, placeholder = "Tap to write. One person types in a section at a time." }) {
  const [editing, setEditing] = useState(false);
  const [starting, setStarting] = useState(false);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const live = useRef({ text: "", rev: 0, timer: null, dirty: false, editing: false, starting: false, typed: null, left: false, chain: Promise.resolve() });
  const otherHolder = holderActive(section.holder, now) && !section.holder.mine ? section.holder : null;

  useEffect(() => () => clearTimeout(live.current.timer), []);

  const stopEditing = () => {
    live.current.editing = false;
    setEditing(false);
  };

  const fail = (err) => {
    const doc = err.response?.data?.data;
    if (doc && pick(doc)) onDoc(doc);
    stopEditing();
    setConflict({ mine: live.current.text, message: errorMessage(err, "Couldn't save this section.") });
  };

  const persist = async (retry = true) => {
    const state = live.current;
    if (!state.editing) return;
    setSaving(true);
    try {
      const { data } = await api.save({ value: state.text, rev: state.rev });
      state.rev = pick(data.data).rev;
      setError("");
      onDoc(data.data);
    } catch (err) {
      const fresh = err.response?.data?.data && pick(err.response.data.data);
      const leaseRanOut = err.response?.status === CONFLICT && fresh && fresh.rev === state.rev && !fresh.holder;
      if (leaseRanOut && retry) {
        try {
          await api.take();
          await persist(false);
        } catch (retryErr) {
          fail(retryErr);
        }
      } else if (err.response?.status === CONFLICT) fail(err);
      else setError(errorMessage(err, "Couldn't save. Keep typing to retry."));
    } finally {
      setSaving(false);
    }
  };

  const flush = () => {
    const state = live.current;
    clearTimeout(state.timer);
    state.dirty = false;
    state.chain = state.chain.then(() => persist());
    return state.chain;
  };

  const focus = async () => {
    if (live.current.editing || live.current.starting || otherHolder) return;
    const before = section.value;
    Object.assign(live.current, { starting: true, typed: null, left: false });
    setText(before);
    setStarting(true);
    setError("");
    setConflict(null);
    try {
      const { data } = await api.take();
      const fresh = pick(data.data);
      Object.assign(live.current, { text: fresh.value, rev: fresh.rev, editing: true, dirty: false });
      setText(fresh.value);
      setEditing(true);
      onDoc(data.data);
      if (live.current.typed !== null && fresh.value === before) change(live.current.typed);
      else if (live.current.typed !== null) setConflict({ mine: live.current.typed, message: "This changed while you were typing." });
    } catch (err) {
      const doc = err.response?.data?.data;
      const message = errorMessage(err, "Someone else is editing this section.");
      if (doc && pick(doc)) onDoc(doc);
      if (live.current.typed) setConflict({ mine: live.current.typed, message });
      else setError(message);
    } finally {
      live.current.starting = false;
      setStarting(false);
    }
    if (live.current.left) blur();
  };

  const type = (value) => {
    if (live.current.editing) return change(value);
    if (!live.current.starting) focus();
    live.current.typed = value;
    return setText(value);
  };

  const change = (value) => {
    live.current.text = value;
    live.current.dirty = true;
    setText(value);
    clearTimeout(live.current.timer);
    live.current.timer = setTimeout(flush, SAVE_DELAY_MS);
  };

  const blur = async () => {
    live.current.left = true;
    if (!live.current.editing) return;
    await (live.current.dirty ? flush() : live.current.chain);
    if (!live.current.editing) return;
    stopEditing();
    api.drop().then(({ data }) => onDoc(data.data)).catch(() => {});
  };

  const copyMine = async () => {
    try {
      await navigator.clipboard.writeText(conflict.mine);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const value = editing || starting ? text : section.value;
  const grow = useAutoGrow(value, autoGrow);
  let status = "";
  if (otherHolder) status = `${otherHolder.name} is typing`;
  else if (editing) status = saving ? "Saving..." : "Saved";
  else if (section.updatedBy) status = `Last edit by ${section.updatedBy.name}`;

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className={`min-w-0 ${labelClassName}`}>
          {hint && <span className="mb-0.5 block font-sans text-[0.7rem] font-normal uppercase tracking-[0.14em] text-gold-deep">{hint}</span>}
          {label}
        </label>
        <span className={`flex max-w-[50%] shrink-0 items-center justify-end gap-1 text-right text-xs ${otherHolder ? "text-gold-deep" : "text-muted"}`} aria-live="polite">
          {otherHolder && <PencilSquareIcon className="h-3.5 w-3.5 shrink-0 animate-pulse" aria-hidden />}
          {status}
        </span>
      </div>
      <Textarea
        ref={grow}
        id={id}
        rows={rows}
        maxLength={VALUE_MAX}
        value={value}
        readOnly={Boolean(otherHolder)}
        onFocus={focus}
        onBlur={blur}
        onChange={(e) => type(e.target.value)}
        placeholder={otherHolder ? "" : placeholder}
        className={`${autoGrow ? "min-h-0!" : ""} ${otherHolder ? "border-gold/60! bg-gold-soft/40!" : editing ? "border-navy!" : ""}`}
      />
      <Notice tone="error">{error}</Notice>
      {conflict && (
        <div className="space-y-2 rounded-2xl border border-danger/20 bg-danger/5 p-3 text-sm">
          <p className="text-danger">{conflict.message}</p>
          <p className="max-h-32 overflow-y-auto whitespace-pre-line rounded-xl border border-line bg-paper p-2.5 text-ink-soft">{conflict.mine || "(empty)"}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={copyMine}>{copied ? "Copied" : "Copy mine"}</Button>
            <Button size="sm" variant="ghost" onClick={() => { setConflict(null); setCopied(false); }}>Use theirs</Button>
          </div>
        </div>
      )}
    </div>
  );
}
