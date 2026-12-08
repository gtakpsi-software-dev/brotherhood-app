"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeftIcon, MegaphoneIcon, SparklesIcon } from "@heroicons/react/24/outline";
import { pledgeProgramAPI } from "@/lib/pledgeProgramApi";
import { errorMessage, formatDeadline } from "@/lib/feedbackFormat";
import SharedText from "@/components/rush/SharedText";
import PeoplePicker from "@/components/pledge/PeoplePicker";
import PledgeChecklist from "@/components/pledge/PledgeChecklist";
import ProgramGate from "@/components/pledge/ProgramGate";
import SessionPledgeList from "@/components/pledge/SessionPledgeList";
import StatusChip from "@/components/pledge/StatusChip";
import { KIND_LABEL, SESSION_STATUS, card, heading, plural, sub } from "@/components/pledge/programText";
import { useSessionDetail, useSessionSheet } from "@/components/pledge/useSessionSheet";
import Avatar from "@/components/ui/Avatar";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import { Input, Label, Select, Textarea } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const SECTION_LABEL = "text-[0.95rem] font-semibold leading-snug text-ink";

const typing = () => document.activeElement?.tagName === "TEXTAREA";

function Pointer({ detail, selected, current, follow, setFollow, onJump, onDiscuss, onNext, canManage }) {
  const currentName = detail.pledges.find((p) => p.id === current)?.name;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gold/40 bg-gold-soft/60 px-4 py-3">
      <p className="flex min-w-0 items-center gap-2 text-sm text-ink">
        <MegaphoneIcon className="h-5 w-5 shrink-0 text-gold-deep" aria-hidden />
        {currentName ? (
          <span className="min-w-0">
            Now discussing <strong className="font-semibold">{currentName}</strong>
            {current !== selected && (
              <button type="button" onClick={onJump} className="hit ml-2 text-navy underline underline-offset-4">Jump there</button>
            )}
          </span>
        ) : (
          <span className="text-ink-soft">{canManage ? "Pick a pledge and press Discuss to bring every scribe to them." : "Waiting for the pledge ed to pick a pledge."}</span>
        )}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-10 items-center gap-2 text-xs text-ink-soft">
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} className="h-4 w-4 accent-navy" />
          Follow
        </label>
        {canManage && (
          <>
            <Button size="sm" variant={current === selected ? "ghost" : "gold"} onClick={onDiscuss} disabled={!selected || current === selected}>Discuss</Button>
            <Button size="sm" variant="outline" onClick={onNext}>Next</Button>
          </>
        )}
      </div>
    </div>
  );
}

function PledgeHeader({ pledge, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <Avatar name={pledge.name} photoUrl={pledge.photoUrl} size="lg" />
        <h2 className="min-w-0 truncate text-xl font-semibold text-ink">{pledge.name}</h2>
      </div>
      {children}
    </div>
  );
}

function ScribeView({ id, detail, sheet, pledge, writable }) {
  const { doc, now, apply } = sheet;
  if (!doc) return <Spinner />;
  const pick = (key) => (next) => next.sections?.find((s) => s.key === key);
  const api = (key) => ({
    take: () => pledgeProgramAPI.takeSection(id, pledge.id, key),
    drop: () => pledgeProgramAPI.dropSection(id, pledge.id, key),
    save: (body) => pledgeProgramAPI.saveSection(id, pledge.id, key, body),
  });
  return (
    <section className={`${card} space-y-5 p-4 sm:p-6`}>
      <PledgeHeader pledge={pledge}>
        <span className="text-xs text-muted">Shared · live</span>
      </PledgeHeader>
      {!writable && <Notice>{detail.status === "closed" ? "This session is closed. Notes are read only." : "This session is a draft. Go live so scribes can type."}</Notice>}
      {doc.sections.map((section) =>
        writable ? (
          <SharedText
            key={`${pledge.id}-${section.key}`}
            id={`notes-${section.key}`}
            label={section.label}
            labelClassName={SECTION_LABEL}
            section={section}
            now={now}
            api={api(section.key)}
            pick={pick(section.key)}
            onDoc={apply}
            rows={7}
            placeholder="Tap to take notes. One scribe types in a section at a time."
          />
        ) : (
          <div key={section.key} className="space-y-2">
            <p className={SECTION_LABEL}>{section.label}</p>
            <p className="min-h-16 whitespace-pre-line rounded-2xl border border-line bg-mist/50 px-4 py-3 text-ink-soft">{section.value || "No notes."}</p>
          </div>
        )
      )}
    </section>
  );
}

function SummaryView({ id, sheet, pledge, showNotes, aiSummaries, onChanged }) {
  const { doc, apply } = sheet;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const loaded = useRef(null);
  const stamp = doc ? `${doc.pledgeId}:${doc.summary?.updatedAt || ""}` : null;

  useEffect(() => {
    if (!doc || loaded.current === stamp) return;
    loaded.current = stamp;
    setText(doc.summary?.text || "");
  }, [doc, stamp]);

  if (!doc) return <Spinner />;
  const saved = doc.summary?.text || "";
  const dirty = text !== saved;

  const run = async (kind, call, message) => {
    setBusy(kind);
    setError("");
    setNotice("");
    try {
      const { data } = await call();
      loaded.current = null;
      apply(data.data);
      setNotice(message);
      onChanged();
    } catch (err) {
      setError(errorMessage(err, "Couldn't save that."));
    } finally {
      setBusy("");
    }
  };

  const save = () => run("save", () => pledgeProgramAPI.saveSummary(id, pledge.id, text.trim()), "Summary saved.");
  return (
    <section className={`${card} space-y-5 p-4 sm:p-6`}>
      <PledgeHeader pledge={pledge}>
        {doc.releasedAt ? <span className="text-xs text-success">Released {formatDeadline(doc.releasedAt)}</span> : <span className="text-xs text-muted">Not released</span>}
      </PledgeHeader>
      <div className="grid gap-3 sm:grid-cols-2">
        {doc.sections.map((s) => (
          <div key={s.key} className="rounded-2xl border border-line bg-mist/50 p-3">
            <p className={sub}>{s.label}</p>
            <p className="mt-1.5 max-h-56 overflow-y-auto whitespace-pre-line text-sm leading-relaxed text-ink">{s.value || <span className="text-muted">No notes.</span>}</p>
          </div>
        ))}
      </div>
      <div className="space-y-2">
        <Label htmlFor="summary-text" hint={doc.summary ? `${doc.summary.source === "ai" ? "AI draft" : "Written"}${doc.summary.editedBy ? ` · ${doc.summary.editedBy.name}` : ""}` : "What the pledge reads"}>Summary for the pledge</Label>
        <Textarea id="summary-text" rows={8} maxLength={4000} value={text} onChange={(e) => setText(e.target.value)} placeholder="General themes: what they did well and what to work on. No names or quotes." disabled={Boolean(busy)} />
        <p className="text-xs text-muted">Brother names never go to the AI, and drafts that name a member are thrown away. Read every draft before releasing it.</p>
      </div>
      <Notice tone="error">{error}</Notice>
      {notice && <Notice tone="success">{notice}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={save} disabled={Boolean(busy) || !dirty}>{busy === "save" ? "Saving…" : "Save"}</Button>
        {aiSummaries && (
          <Button size="sm" variant="outline" disabled={Boolean(busy) || !doc.sections.some((s) => s.value.trim())} onClick={() => run("ai", () => pledgeProgramAPI.draftSummary(id, pledge.id), "Draft ready. Edit it before releasing.")}>
            <SparklesIcon className="h-4 w-4" aria-hidden />
            {busy === "ai" ? "Drafting…" : "Draft with AI"}
          </Button>
        )}
        {doc.releasedAt ? (
          <Button size="sm" variant="ghost" disabled={Boolean(busy)} onClick={() => run("release", () => pledgeProgramAPI.release(id, pledge.id, false), "Hidden from the pledge.")}>Hide from pledge</Button>
        ) : (
          <Button size="sm" variant="gold" disabled={Boolean(busy) || dirty || !(saved.trim() || (showNotes && doc.sections.some((s) => s.value.trim())))} onClick={() => run("release", () => pledgeProgramAPI.release(id, pledge.id, true), "Released to the pledge.")}>Release</Button>
        )}
      </div>
    </section>
  );
}

function SettingsView({ detail, onSaved, onDeleted }) {
  const [form, setForm] = useState(() => ({
    title: detail.title,
    kind: detail.kind,
    sections: detail.sections,
    pledgeIds: detail.pledges.map((p) => p.id),
    scribeIds: detail.scribes.map((s) => s.id),
    showNotes: detail.showNotes,
  }));
  const [people, setPeople] = useState({ pledges: detail.pledges, brothers: detail.scribes });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  useEffect(() => {
    pledgeProgramAPI.people().then(({ data }) => setPeople(data.data)).catch(() => {});
  }, []);

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data } = await pledgeProgramAPI.updateSession(detail.id, {
        ...form,
        title: form.title.trim(),
        sections: form.sections.filter((s) => s.label.trim()).map((s) => ({ ...(s.key && { key: s.key }), label: s.label.trim() })),
      });
      onSaved(data.data);
      setNotice("Saved.");
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the session."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm("Delete this session and every note in it?")) return;
    setBusy(true);
    try {
      await pledgeProgramAPI.deleteSession(detail.id);
      onDeleted();
    } catch (err) {
      setError(errorMessage(err, "Couldn't delete the session."));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className={`${card} mx-auto max-w-3xl space-y-5 p-4 sm:p-6`}>
      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <div>
          <Label htmlFor="s-title">Title</Label>
          <Input id="s-title" value={form.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} disabled={busy} />
        </div>
        <div>
          <Label htmlFor="s-kind">Kind</Label>
          <Select id="s-kind" value={form.kind} onChange={(e) => set({ kind: e.target.value })} disabled={busy}>
            {Object.entries(KIND_LABEL).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </Select>
        </div>
      </div>
      <div className="space-y-2">
        <p className={sub}>Sections scribes fill in</p>
        {form.sections.map((s, i) => (
          <div key={s.key || i} className="flex gap-2">
            <Input aria-label="Section name" value={s.label} maxLength={60} onChange={(e) => set({ sections: form.sections.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} disabled={busy} />
            <Button variant="ghost" size="sm" onClick={() => set({ sections: form.sections.filter((_, j) => j !== i) })} disabled={busy || form.sections.length < 2}>Remove</Button>
          </div>
        ))}
        {form.sections.length < 8 && <Button size="sm" variant="ghost" onClick={() => set({ sections: [...form.sections, { label: "" }] })} disabled={busy}>Add section</Button>}
      </div>
      <PeoplePicker id="s-scribes" label="Scribes" hint="Brothers who can type in this session" people={people.brothers} value={form.scribeIds} onChange={(scribeIds) => set({ scribeIds })} disabled={busy} placeholder="Add a brother by name" />
      <div>
        <Label htmlFor="s-pledges" hint={plural(form.pledgeIds.length, "pledge")}>Pledges</Label>
        <PledgeChecklist id="s-pledges" people={people.pledges} value={form.pledgeIds} onChange={(pledgeIds) => set({ pledgeIds })} disabled={busy} />
      </div>
      <label className="flex items-start gap-3 text-sm text-ink">
        <input type="checkbox" checked={form.showNotes} onChange={(e) => set({ showNotes: e.target.checked })} disabled={busy} className="mt-0.5 h-4 w-4 accent-navy" />
        <span>
          Show full notes to pledges
          <span className="block text-xs text-muted">When released, pledges see each section as typed, without who typed it. Off means they see only the summary.</span>
        </span>
      </label>
      <Notice tone="error">{error}</Notice>
      {notice && <Notice tone="success">{notice}</Notice>}
      <div className="flex flex-wrap justify-between gap-2">
        <Button variant="ghost" onClick={remove} disabled={busy} className="text-danger!">Delete session</Button>
        <Button type="submit" disabled={busy || !form.title.trim() || !form.pledgeIds.length}>{busy ? "Saving…" : "Save"}</Button>
      </div>
    </form>
  );
}

const VIEWS = [
  { key: "scribe", label: "Notes" },
  { key: "summaries", label: "Summaries" },
  { key: "settings", label: "Settings" },
];

const NEXT_STATUS = {
  draft: { status: "live", label: "Go live" },
  live: { status: "closed", label: "Close session" },
  closed: { status: "live", label: "Reopen" },
};

function Session({ access }) {
  const { id } = useParams();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { detail, setDetail, error, reload } = useSessionDetail(id);
  const [selected, setSelected] = useState(params.get("pledge") || null);
  const [current, setCurrent] = useState(null);
  const [follow, setFollow] = useState(true);
  const [status, setStatus] = useState(null);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const manager = Boolean(detail?.canManage);
  const view = manager && VIEWS.some((v) => v.key === params.get("view")) ? params.get("view") : "scribe";

  const onPointer = useCallback((pointer, nextStatus) => {
    setCurrent(pointer);
    if (nextStatus) setStatus(nextStatus);
  }, []);
  const sheet = useSessionSheet(id, view === "settings" ? null : selected, onPointer);

  useEffect(() => {
    if (!detail) return;
    setCurrent((c) => c ?? detail.currentPledgeId);
    setStatus(detail.status);
    if (!selected || !detail.pledges.some((p) => p.id === selected)) setSelected(detail.currentPledgeId || detail.pledges[0]?.id || null);
  }, [detail, selected]);

  useEffect(() => {
    if (detail && follow && view === "scribe" && current && current !== selected && !typing()) setSelected(current);
  }, [detail, current, follow, selected, view, sheet.now]);

  const setView = (next) => router.replace(next === "scribe" ? pathname : `${pathname}?view=${next}`, { scroll: false });

  const act = async (call, after, message) => {
    setActionError("");
    setNotice("");
    try {
      const { data } = await call();
      after?.(data.data);
      if (message) setNotice(typeof message === "function" ? message(data.data) : message);
    } catch (err) {
      setActionError(errorMessage(err, "Couldn't do that."));
    }
  };

  if (!detail) {
    if (error.status === 403 || error.status === 404) {
      return <div className="mx-auto w-full max-w-xl flex-1 px-5 py-12"><EmptyState title={error.status === 404 ? "Session not found" : "Not your session"} description={error.message} action={<Button href="/pledge-program" variant="outline">Pledge program</Button>} /></div>;
    }
    return error.message ? <div className="mx-auto w-full max-w-xl flex-1 px-5 py-12"><Notice tone="error">{error.message}</Notice></div> : <Spinner className="flex-1" />;
  }

  const liveStatus = status || detail.status;
  const pledge = detail.pledges.find((p) => p.id === selected);
  const writable = liveStatus === "live" || manager;
  const discuss = (pledgeId) => act(() => pledgeProgramAPI.setCurrent(id, pledgeId), (d) => setCurrent(d.currentPledgeId));
  const next = () => {
    const index = detail.pledges.findIndex((p) => p.id === (current || selected));
    const target = detail.pledges[(index + 1) % detail.pledges.length];
    if (!target) return;
    setSelected(target.id);
    discuss(target.id);
  };
  const transition = NEXT_STATUS[liveStatus];

  return (
    <div className="mx-auto w-full max-w-7xl flex-1 space-y-4 px-4 pb-12 pt-3 sm:px-8 sm:pt-6">
      <Link href={manager ? "/pledge-ed?tab=sessions" : "/pledge-program"} className="hit -ml-1 inline-flex min-h-10 items-center gap-1 text-sm text-ink-soft">
        <ChevronLeftIcon className="h-4 w-4" aria-hidden />
        {manager ? "Feedback sessions" : "Pledge program"}
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-gold-deep">{KIND_LABEL[detail.kind]} · {plural(detail.pledges.length, "pledge")} · {plural(detail.scribes.length, "scribe")}</p>
          <h1 className="mt-1 flex flex-wrap items-center gap-3 text-2xl font-semibold leading-tight text-ink">
            {detail.title}
            <StatusChip map={SESSION_STATUS} status={liveStatus} />
          </h1>
        </div>
        {manager && (
          <div className="flex flex-wrap items-center gap-2">
            <div role="tablist" className="flex gap-1 rounded-full border border-line bg-paper p-1">
              {VIEWS.map((v) => (
                <button key={v.key} type="button" role="tab" aria-selected={view === v.key} onClick={() => setView(v.key)} className={`min-h-10 rounded-full px-4 text-sm sm:min-h-8 sm:text-xs ${view === v.key ? "bg-navy text-paper" : "text-ink-soft hover:text-navy"}`}>
                  {v.label}
                </button>
              ))}
            </div>
            <Button size="sm" variant={liveStatus === "draft" ? "gold" : "outline"} onClick={() => act(() => pledgeProgramAPI.updateSession(id, { status: transition.status }), (d) => { setDetail(d); setStatus(d.status); })}>
              {transition.label}
            </Button>
          </div>
        )}
      </div>
      <Notice tone="error">{actionError || sheet.error}</Notice>
      {notice && <Notice tone="success">{notice}</Notice>}

      {view === "settings" ? (
        <SettingsView detail={detail} onSaved={(d) => { setDetail(d); setStatus(d.status); }} onDeleted={() => router.push("/pledge-ed?tab=sessions")} />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[17rem_1fr]">
          <SessionPledgeList pledges={detail.pledges} selected={selected} current={current} onSelect={setSelected} mode={view} />
          <div className="min-w-0 space-y-4">
            {view === "scribe" ? (
              <Pointer detail={detail} selected={selected} current={current} follow={follow} setFollow={setFollow} onJump={() => setSelected(current)} onDiscuss={() => discuss(selected)} onNext={next} canManage={manager} />
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-paper px-4 py-3">
                <p className="text-sm text-ink-soft">
                  {detail.counts.summaries} of {detail.counts.pledges} have a summary · {detail.counts.released} released
                  {detail.showNotes && " · pledges also see full notes"}
                </p>
                <Button size="sm" variant="gold" onClick={() => act(() => pledgeProgramAPI.releaseAll(id), () => reload(), (r) => `Released ${plural(r.released, "pledge")}${r.skipped ? `. ${r.skipped} still need a summary.` : "."}`)}>
                  Release all ready
                </Button>
              </div>
            )}
            {!pledge ? (
              <EmptyState title="No pledges" description="Add pledges to this session in Settings." />
            ) : view === "summaries" ? (
              <SummaryView key={pledge.id} id={id} sheet={sheet} pledge={pledge} showNotes={detail.showNotes} aiSummaries={access.aiSummaries} onChanged={reload} />
            ) : (
              <ScribeView id={id} detail={{ ...detail, status: liveStatus }} sheet={sheet} pledge={pledge} writable={writable} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function SessionPage() {
  return (
    <ProgramGate need="any">
      {(access) => (
        <Suspense fallback={<Spinner />}>
          <Session access={access} />
        </Suspense>
      )}
    </ProgramGate>
  );
}
