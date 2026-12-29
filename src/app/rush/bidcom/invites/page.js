"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardDocumentIcon, MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import Hero from "@/components/feedback/Hero";
import BlindPhoto from "@/components/rush/BlindPhoto";
import InviteMark, { InviteChip, InviteRead } from "@/components/rush/InviteMark";
import LiveGate from "@/components/rush/LiveGate";
import { columnLabel, displayName } from "@/components/rush/bidcomText";
import { INVITE_STAGES, stageOf } from "@/components/rush/inviteText";
import { whenIn } from "@/components/rush/rushFormat";
import useShowNames from "@/components/rush/useShowNames";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const BIDCOM_ONLY = { title: "Bid committee only", description: "This workspace is for this season's bid committee and admins." };
const FILTERS = [
  { key: "", label: "Everyone" },
  { key: "invited", label: "Invited" },
  { key: "not", label: "Not invited" },
  { key: "undecided", label: "Undecided" },
  { key: "pending", label: "Not published" },
];
const panel = "rounded-[28px] border border-line bg-paper p-4 sm:p-5";

const matches = (row, query) => {
  const q = query.trim().toLowerCase().replace(/^r-?/, "");
  if (!q) return true;
  const code = row.code.toLowerCase().slice(2);
  const name = displayName(row).toLowerCase();
  return code.startsWith(q) || (name !== row.code.toLowerCase() && name.includes(q));
};

const passes = (row, stage, filter) => {
  const mark = row.invites[stage];
  if (filter === "invited") return mark.invited;
  if (filter === "not") return mark.marked && !mark.invited;
  if (filter === "undecided") return !mark.marked;
  if (filter === "pending") return mark.pending;
  return true;
};

const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

async function writeClipboard(load) {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    const blob = load().then((text) => new Blob([text], { type: "text/plain" }));
    await navigator.clipboard.write([new ClipboardItem({ "text/plain": blob })]);
    return;
  }
  if (!navigator.clipboard?.writeText) throw new Error("No clipboard");
  await navigator.clipboard.writeText(await load());
}

function CopyEmails({ stage }) {
  const [busy, setBusy] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [fallback, setFallback] = useState("");

  const copy = async (format) => {
    let result = null;
    const load = async () => {
      if (!result) result = (await rushAPI.inviteEmails(stage)).data.data;
      return result.emails.join(format === "list" ? "\n" : ", ");
    };
    setBusy(format);
    setMessage("");
    setError("");
    setFallback("");
    try {
      await writeClipboard(load);
      setMessage(result.count ? `Copied ${plural(result.count, "email")}${format === "list" ? ", one per line" : ""}.` : "No published invites to copy yet.");
    } catch (err) {
      try {
        await load();
        setFallback(result.emails.join("\n"));
        setMessage(`Couldn't reach the clipboard. Select the ${plural(result.count, "email")} below and copy them.`);
      } catch (loadErr) {
        setError(errorMessage(loadErr, "Couldn't load the emails."));
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-2 rounded-2xl border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => copy("comma")} disabled={Boolean(busy)}>
          <ClipboardDocumentIcon className="h-4 w-4" aria-hidden />
          {busy === "comma" ? "Copying..." : "Copy invitee emails"}
        </Button>
        <button type="button" onClick={() => copy("list")} disabled={Boolean(busy)} className="hit min-h-10 px-2 text-sm text-ink-soft underline underline-offset-4 disabled:opacity-60">
          {busy === "list" ? "Copying..." : "Copy as list"}
        </button>
      </div>
      <p className="text-xs text-muted">Published invites only. Comma-separated for Gmail BCC.</p>
      {message && <p className={`text-sm ${fallback ? "text-ink-soft" : "text-success"}`} role="status">{message}</p>}
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      {fallback && (
        <>
          <label htmlFor={`emails-${stage}`} className="sr-only">Invitee emails</label>
          <textarea
            id={`emails-${stage}`}
            readOnly
            rows={6}
            value={fallback}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded-2xl border border-line bg-mist/50 px-3 py-2 font-mono text-sm text-ink focus:border-navy focus:outline-none"
          />
        </>
      )}
    </div>
  );
}

function StagePanel({ season, data, stage, outLabel, onFill, onPublish, busy }) {
  const info = data.stages[stage];
  const [confirming, setConfirming] = useState(false);
  const night = stage === "closedNight" ? info.night : null;
  const noNight = stage === "closedNight" && !night;

  return (
    <section className={`${panel} space-y-4`}>
      <div className="space-y-1">
        <h2 className="font-display text-base uppercase tracking-[0.12em] text-navy">{stageOf(stage).label}</h2>
        {stage === "pis" && <p className="text-sm text-ink-soft">Everyone picks interview times when they register. The PIS schedule only places invited rushees.</p>}
        {night && (
          <p className="text-sm text-ink-soft">
            {night.name}
            {night.startsAt ? ` · ${whenIn(season, night.startsAt)}` : " · no time set"}
            {night.location && ` · ${night.location}`}
          </p>
        )}
        {noNight && <Notice>Add a closed night on the admin Season tab before publishing these.</Notice>}
      </div>
      <dl className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        {[
          ["Invited", info.invited],
          ["Undecided", info.undecided],
          ["Published", info.published],
          ["Not published", info.pending],
        ].map(([label, value]) => (
          <div key={label} className={`rounded-2xl px-2 py-2.5 ${["Not published", "Undecided"].includes(label) && value ? "bg-gold-soft" : "bg-mist"}`}>
            <dt className="text-[0.7rem] uppercase tracking-[0.1em] text-muted">{label}</dt>
            <dd className="font-display text-xl text-navy">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted">
        {info.publishedAt ? `Last published ${whenIn(season, info.publishedAt)}.` : "Not published yet."} Rushees see nothing until someone publishes.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {data.canMark && outLabel && (
          <Button size="sm" variant="outline" onClick={onFill} disabled={busy}>
            Invite everyone not in {outLabel}
          </Button>
        )}
        {data.canPublish && !confirming && (
          <Button size="sm" onClick={() => setConfirming(true)} disabled={busy || noNight || !info.pending}>
            Publish invites
          </Button>
        )}
      </div>
      {confirming && (
        <div className="space-y-3 rounded-2xl border border-navy/20 bg-mist p-4">
          <p className="text-sm text-ink">
            This sends {info.pending === 1 ? "1 change" : `${info.pending} changes`} to the rush site. {stage === "pis" ? "Only invited rushees get placed on the PIS schedule; they see their time once you publish the schedule." : "Invited rushees see the closed night; removed invites disappear."}
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setConfirming(false)} disabled={busy}>Cancel</Button>
            <Button
              size="sm"
              onClick={async () => {
                await onPublish();
                setConfirming(false);
              }}
              disabled={busy}
            >
              {busy ? "Publishing..." : "Publish"}
            </Button>
          </div>
        </div>
      )}
      {!data.canPublish && <p className="text-xs text-muted">{data.canMark ? "" : "Leads and scribes mark invites. "}A bid committee chair or an admin publishes.</p>}
      {data.canCopyEmails && <CopyEmails stage={stage} />}
    </section>
  );
}

function Row({ row, stage, columns, revealed, canMark, onSaved }) {
  const named = displayName(row) !== row.code;
  return (
    <li className="space-y-3 rounded-[24px] border border-line bg-paper p-3 sm:p-4">
      <div className="flex gap-3">
        <BlindPhoto rushee={row} revealed={revealed} className="h-14 w-12 rounded-2xl text-sm" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <Link href={`/rush/bidcom/${row.code}`} className="block font-display text-lg leading-tight tracking-[0.08em] text-navy">
            {row.code}
            {named && <span className="ml-2 font-sans text-sm font-semibold tracking-normal text-ink">{displayName(row)}</span>}
          </Link>
          <div className="flex flex-wrap gap-1.5 text-xs">
            <span className="rounded-full bg-navy px-2.5 py-0.5 text-paper">{columnLabel(columns, row.column)}</span>
            {INVITE_STAGES.filter((s) => s.key !== stage).map((s) => (
              <InviteChip key={s.key} stage={s.key} mark={row.invites[s.key]} short />
            ))}
          </div>
        </div>
      </div>
      {canMark ? (
        <InviteMark key={row.invites[stage].reason} stage={stage} code={row.code} mark={row.invites[stage]} onSaved={onSaved} compact />
      ) : (
        <InviteRead stage={stage} mark={row.invites[stage]} />
      )}
    </li>
  );
}

function Invites({ live }) {
  const { season } = live;
  const [state, setState] = useState({ data: null, error: "" });
  const [canReveal, setCanReveal] = useState(false);
  const [showNames, toggleNames] = useShowNames(canReveal);
  const [stage, setStage] = useState("pis");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const apply = useCallback((data) => {
    setCanReveal(data.canReveal);
    setState({ data, error: "" });
  }, []);

  const load = useCallback(() => {
    rushAPI
      .invites(showNames)
      .then(({ data }) => apply(data.data))
      .catch((err) => setState((current) => ({ ...current, error: errorMessage(err, "Couldn't load invites.") })));
  }, [showNames, apply]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (call, message) => {
    setBusy(true);
    setNotice("");
    try {
      const { data } = await call();
      apply(data.data.list);
      setNotice(message(data.data));
    } catch (err) {
      setState((current) => ({ ...current, error: errorMessage(err, "Something went wrong.") }));
    } finally {
      setBusy(false);
    }
  };

  const saved = (result) => {
    setState((current) => ({
      ...current,
      data: { ...current.data, rushees: current.data.rushees.map((r) => (r.code === result.code ? { ...r, invites: result.invites } : r)) },
    }));
    load();
  };

  const { data, error } = state;
  const shown = useMemo(() => (data?.rushees || []).filter((r) => passes(r, stage, filter) && matches(r, query)), [data, stage, filter, query]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.key, (data?.rushees || []).filter((r) => passes(r, stage, f.key)).length])), [data, stage]);
  const outLabel = data?.outColumn ? columnLabel(data.columns, data.outColumn) : null;

  let body;
  if (!data) body = error ? null : <Spinner />;
  else if (!data.rushees.length) body = <EmptyState title="No rushees yet" description="Rushees show up here once they register." />;
  else if (!shown.length) body = <p className="py-12 text-center text-sm text-muted">No rushees match.</p>;
  else {
    body = (
      <ul className="grid gap-2.5 lg:grid-cols-2">
        {shown.map((row) => (
          <Row key={row.code} row={row} stage={stage} columns={data.columns} revealed={data.revealed} canMark={data.canMark} onSaved={saved} />
        ))}
      </ul>
    );
  }

  return (
    <>
      <Hero eyebrow={`Bid committee · ${season.name}`} title="Invites" description="Mark who gets a PIS invite and a closed night invite. Nothing reaches rushees until it's published." width="max-w-6xl">
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <Button href="/rush/bidcom" size="sm" variant="light">Rushees</Button>
          {canReveal && (
            <Button size="sm" variant={showNames ? "gold" : "light"} onClick={toggleNames} aria-pressed={showNames}>
              {showNames ? "Hide names" : "Show names"}
            </Button>
          )}
        </div>
      </Hero>
      <div className="mx-auto w-full max-w-6xl flex-1 space-y-4 px-4 py-4 sm:px-8 sm:py-6">
        <div role="tablist" aria-label="Which invite" className="grid grid-cols-2 gap-1 rounded-full border border-line bg-paper p-1">
          {INVITE_STAGES.map((s) => (
            <button
              key={s.key}
              type="button"
              role="tab"
              aria-selected={stage === s.key}
              onClick={() => {
                setStage(s.key);
                setNotice("");
              }}
              className={`min-h-10 rounded-full px-3 text-sm ${stage === s.key ? "bg-navy text-paper" : "text-ink-soft"}`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <Notice tone="error">{error}</Notice>
        {notice && <Notice tone="success">{notice}</Notice>}
        {data && (
          <StagePanel
            key={stage}
            season={season}
            data={data}
            stage={stage}
            outLabel={outLabel}
            busy={busy}
            onFill={() => run(() => rushAPI.fillInvites(stage, showNames), (r) => (r.added ? `Invited ${r.added} more. Publish when you're ready.` : "Everyone outside that column is already invited."))}
            onPublish={() => run(() => rushAPI.publishInvites(stage, showNames), (r) => `Published. ${r.updated === 1 ? "1 rushee" : `${r.updated} rushees`} updated.`)}
          />
        )}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 basis-56">
            <MagnifyingGlassIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted" aria-hidden />
            <label htmlFor="invite-search" className="sr-only">Find a rushee</label>
            <input
              id="invite-search"
              type="search"
              autoComplete="off"
              placeholder={showNames ? "Code or name" : "Code, like 07"}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-11 w-full appearance-none rounded-full border border-line bg-paper pl-11 pr-4 text-base text-ink placeholder:text-muted/80 focus:border-navy focus:outline-none focus:ring-2 focus:ring-gold-bright/30 sm:text-sm"
            />
          </div>
          <div role="tablist" aria-label="Filter" className="no-scrollbar scroll-fade-x flex min-w-0 gap-1.5 overflow-x-auto">
            {FILTERS.map((f) => (
              <button
                key={f.key || "all"}
                type="button"
                role="tab"
                aria-selected={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={`min-h-10 shrink-0 rounded-full border px-3.5 text-sm ${filter === f.key ? "border-navy bg-navy text-paper" : "border-line bg-paper text-ink-soft"}`}
              >
                {f.label}
                {data && <span className={`ml-1.5 tabular-nums ${filter === f.key ? "text-gold-light" : "text-muted"}`}>{counts[f.key]}</span>}
              </button>
            ))}
          </div>
        </div>
        {body}
      </div>
    </>
  );
}

export default function InvitesPage() {
  return (
    <ProtectedRoute role="brother">
      <LiveGate permission="rush.bidcom" denied={BIDCOM_ONLY}>{(live) => <Invites live={live} />}</LiveGate>
    </ProtectedRoute>
  );
}
