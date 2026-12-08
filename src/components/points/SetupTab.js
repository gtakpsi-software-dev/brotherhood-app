"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDownIcon, ArrowUpIcon, TrashIcon } from "@heroicons/react/24/outline";
import { pointsAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import Button from "@/components/ui/Button";
import { Input, Label, Select, Textarea } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const card = "rounded-[30px] border border-line bg-paper p-5 sm:p-6";
const title = "font-display text-sm uppercase tracking-[0.14em] text-navy";
const small = "h-11! px-3!";

const blankCategory = () => ({ key: Math.random().toString(36).slice(2), name: "", type: "Attendance", defaultPoints: "", cap: "", notes: "" });

const toRow = (c) => ({ key: c.id, id: c.id, name: c.name, type: c.type, defaultPoints: String(c.defaultPoints ?? ""), cap: c.cap === null ? "" : String(c.cap), notes: c.notes || "" });

function NewSemester({ onCreated }) {
  const [term, setTerm] = useState(new Date().getMonth() < 6 ? "Spring" : "Fall");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { data } = await pointsAPI.createSemester({ term, year: Number(year) });
      onCreated(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't create that semester."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={card}>
      <h2 className={title}>New semester</h2>
      <Notice tone="error" className="mt-3">{error}</Notice>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div className="w-36">
          <Label htmlFor="new-term">Term</Label>
          <Select id="new-term" value={term} onChange={(e) => setTerm(e.target.value)}>
            <option>Spring</option>
            <option>Fall</option>
          </Select>
        </div>
        <div className="w-28">
          <Label htmlFor="new-year">Year</Label>
          <Input id="new-year" type="number" inputMode="numeric" value={year} onChange={(e) => setYear(e.target.value)} />
        </div>
        <Button type="submit" size="sm" disabled={busy}>Create</Button>
      </div>
    </form>
  );
}

function SemesterSettings({ semester, statuses, onSaved }) {
  const [status, setStatus] = useState(semester.status);
  const [needed, setNeeded] = useState(() => Object.fromEntries(semester.requirements.map((r) => [r.status, String(r.pointsNeeded)])));
  const [finesNote, setFinesNote] = useState(semester.finesNote);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setSaved("");
    const requirements = statuses.filter((s) => needed[s] !== undefined && needed[s] !== "").map((s) => ({ status: s, pointsNeeded: Number(needed[s]) }));
    try {
      await pointsAPI.updateSemester(semester.id, { status, requirements, finesNote });
      setSaved("Saved.");
      onSaved();
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the semester."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={title}>{semester.label}</h2>
        <div role="radiogroup" aria-label="Semester status" className="flex gap-1.5">
          {["active", "closed"].map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={status === s}
              onClick={() => setStatus(s)}
              className={`min-h-11 rounded-full border px-4 text-xs capitalize sm:min-h-9 ${status === s ? "border-navy bg-navy text-paper" : "border-line text-ink-soft hover:border-navy"}`}
            >
              {s === "active" ? "Current" : "Closed"}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-xs text-muted">Only one semester is current. Events and the member page use it by default.</p>
      <Notice tone="error" className="mt-3">{error}</Notice>
      <Notice tone="success" className="mt-3">{saved}</Notice>
      <p className="mt-5 text-xs font-semibold uppercase tracking-[0.18em] text-ink-soft">Points needed by status</p>
      <p className="mt-1 text-xs text-muted">Leave blank when a status has no requirement. Pledge applies to pledges without a status.</p>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {statuses.map((s) => (
          <div key={s}>
            <Label htmlFor={`need-${s}`}>{s}</Label>
            <Input
              id={`need-${s}`}
              type="number"
              inputMode="numeric"
              min="0"
              value={needed[s] ?? ""}
              onChange={(e) => setNeeded((n) => ({ ...n, [s]: e.target.value }))}
              className={small}
            />
          </div>
        ))}
      </div>
      <div className="mt-5">
        <Label htmlFor="fines-note" hint="Optional">Fines note</Label>
        <Textarea id="fines-note" value={finesNote} onChange={(e) => setFinesNote(e.target.value)} maxLength={1000} rows={2} placeholder="Where fines are tracked and how they're paid" />
      </div>
      <div className="mt-4 flex justify-end">
        <Button type="submit" size="sm" disabled={busy}>{busy ? "Saving…" : "Save semester"}</Button>
      </div>
    </form>
  );
}

function CategoriesEditor({ semester, types, onSaved }) {
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await pointsAPI.categories(semester.id);
      setRows(data.data.map(toRow));
    } catch (err) {
      setError(errorMessage(err, "Couldn't load categories."));
    }
  }, [semester.id]);

  useEffect(() => {
    load();
  }, [load]);

  const edit = (key, field, value) => setRows((list) => list.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
  const move = (index, by) =>
    setRows((list) => {
      const next = [...list];
      const [row] = next.splice(index, 1);
      next.splice(index + by, 0, row);
      return next;
    });

  const run = async (work, done) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data } = await work();
      done(data.data);
      onSaved();
    } catch (err) {
      setError(errorMessage(err, "Couldn't save categories."));
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(
      () =>
        pointsAPI.saveCategories(
          semester.id,
          rows.map((r) => ({
            ...(r.id && { id: r.id }),
            name: r.name.trim(),
            type: r.type,
            defaultPoints: r.defaultPoints === "" ? 0 : Number(r.defaultPoints),
            cap: r.cap === "" ? null : Number(r.cap),
            notes: r.notes.trim(),
          }))
        ),
      (list) => {
        setRows(list.map(toRow));
        setNotice("Categories saved.");
      }
    );

  const seed = () =>
    run(
      () => pointsAPI.seed(semester.id),
      (data) => {
        setRows(data.categories.map(toRow));
        setNotice(`Copied ${data.count} categories from ${data.from}.`);
      }
    );

  if (!rows) return error ? <Notice tone="error">{error}</Notice> : <Spinner />;

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={title}>Categories</h2>
        {!rows.some((r) => r.id) && (
          <Button size="sm" variant="outline" onClick={seed} disabled={busy}>Start from last semester&apos;s categories</Button>
        )}
      </div>
      <p className="mt-1 text-xs text-muted">The columns of the points table. Events default to a category&apos;s points. A cap limits what one member can earn in a category; negative adjustments still subtract.</p>
      <Notice tone="error" className="mt-3">{error}</Notice>
      <Notice tone="success" className="mt-3">{notice}</Notice>
      <ul className="mt-4 space-y-3">
        {rows.map((r, i) => (
          <li key={r.key} className="rounded-2xl border border-line bg-mist/50 p-3">
            <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_6rem_6rem_auto] sm:items-end">
              <div>
                <Label htmlFor={`cat-name-${r.key}`}>Name</Label>
                <Input id={`cat-name-${r.key}`} value={r.name} onChange={(e) => edit(r.key, "name", e.target.value)} maxLength={60} className={small} />
              </div>
              <div>
                <Label htmlFor={`cat-type-${r.key}`}>Type</Label>
                <Select id={`cat-type-${r.key}`} value={r.type} onChange={(e) => edit(r.key, "type", e.target.value)}>
                  {types.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:contents">
                <div>
                  <Label htmlFor={`cat-points-${r.key}`}>Points</Label>
                  <Input id={`cat-points-${r.key}`} type="number" inputMode="decimal" step="any" value={r.defaultPoints} onChange={(e) => edit(r.key, "defaultPoints", e.target.value)} className={small} />
                </div>
                <div>
                  <Label htmlFor={`cat-cap-${r.key}`}>Cap</Label>
                  <Input id={`cat-cap-${r.key}`} type="number" inputMode="decimal" min="0" step="any" placeholder="None" value={r.cap} onChange={(e) => edit(r.key, "cap", e.target.value)} className={small} />
                </div>
              </div>
              <div className="flex justify-end gap-1">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${r.name || "category"} up`} className="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-paper disabled:opacity-30">
                  <ArrowUpIcon className="h-4 w-4" aria-hidden />
                </button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={`Move ${r.name || "category"} down`} className="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-paper disabled:opacity-30">
                  <ArrowDownIcon className="h-4 w-4" aria-hidden />
                </button>
                <button type="button" onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))} aria-label={`Remove ${r.name || "category"}`} className="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-paper hover:text-danger">
                  <TrashIcon className="h-4 w-4" aria-hidden />
                </button>
              </div>
            </div>
            <Input value={r.notes} onChange={(e) => edit(r.key, "notes", e.target.value)} maxLength={300} placeholder="Notes (optional)" aria-label={`Notes for ${r.name || "category"}`} className={`mt-2 ${small}`} />
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap justify-between gap-2">
        <Button size="sm" variant="outline" onClick={() => setRows((list) => [...list, blankCategory()])} disabled={busy}>Add category</Button>
        <Button size="sm" onClick={save} disabled={busy || rows.some((r) => !r.name.trim())}>{busy ? "Saving…" : "Save categories"}</Button>
      </div>
    </section>
  );
}

export default function SetupTab({ setup, semester, onChanged, onCreated }) {
  return (
    <div className="space-y-5">
      {semester ? (
        <>
          <SemesterSettings key={`${semester.id}-${semester.status}`} semester={semester} statuses={setup.statuses} onSaved={onChanged} />
          <CategoriesEditor key={semester.id} semester={semester} types={setup.types} onSaved={onChanged} />
        </>
      ) : (
        <Notice>Create the first semester to start tracking points.</Notice>
      )}
      <NewSemester onCreated={onCreated} />
    </div>
  );
}
