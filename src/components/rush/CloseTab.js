"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/20/solid";
import { rushAPI } from "@/lib/api";
import initials from "@/lib/initials";
import { errorMessage } from "@/lib/feedbackFormat";
import { formatWhen } from "@/lib/zonedTime";
import Button from "@/components/ui/Button";
import { Input, Label, Textarea } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";
import Tag from "@/components/ui/Tag";
import { card, sectionTitle } from "./seasonText";
import useLazyPhoto from "./useLazyPhoto";

const ZONE = "America/New_York";

const LABELS = {
  rushees: "Rushees",
  rushcomments: "Comments and ratings",
  rushcommentflags: "Comment flags",
  rushattendance: "Check-ins",
  rushbidcomreviews: "Bid committee reviews",
  rushquickvotes: "Quick votes",
  rushbidcompresence: "Bid committee room presence",
  rushballots: "Ballots",
  rushvotes: "Votes",
  rushpisinterviews: "PIS interviews",
  rushpissheets: "PIS answer sheets",
  rushpisavailability: "PIS interviewer availability",
  rushaudit: "Rush audit log",
  registrations: "Registrations",
  photoFiles: "Photos",
  photoChunks: "Photo storage chunks",
  pisslots: "PIS slots",
  season: "Public season page",
  emailcodes: "Sign-in codes",
  ratecounters: "Rate limit counters",
};

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const fullName = (b) => [b.firstName, b.lastName].filter(Boolean).join(" ") || "Registration deleted";

function Step({ n, title, state, children }) {
  const tag = { done: <Tag tone="gold">Done</Tag>, next: <Tag tone="dark">Next</Tag>, waiting: <Tag>Waiting</Tag> }[state];
  return (
    <section className={`${card} space-y-4`}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-mist font-display text-sm text-navy">{n}</span>
        <h3 className={`${sectionTitle} flex-1`}>{title}</h3>
        {tag}
      </div>
      {children}
    </section>
  );
}

const EMAIL_SHAPE = /^\S+@\S+\.\S+$/;
const SCHOOL_EMAIL = /@(?:[a-z0-9-]+\.)*gatech\.edu$/;

const hasRegistration = (b) => Boolean(b.gtEmail && b.firstName && b.lastName);
const needsEmail = (b) => !b.converted && !b.existingUserId && hasRegistration(b);
const cleanEmail = (value) => String(value || "").trim().toLowerCase();

const emailProblems = (bids, emails) => {
  const problems = {};
  const owners = new Map();
  bids.filter(needsEmail).forEach((b) => {
    const email = cleanEmail(emails[b.rusheeId]);
    if (!email) return;
    if (!EMAIL_SHAPE.test(email)) problems[b.rusheeId] = "Not a valid email.";
    else if (SCHOOL_EMAIL.test(email)) problems[b.rusheeId] = "Use a personal email, not a GT address.";
    else if (owners.has(email)) problems[b.rusheeId] = `Same email as ${fullName(owners.get(email))}.`;
    else owners.set(email, b);
  });
  return problems;
};

function BidStatus({ bid }) {
  if (bid.converted) return <Tag tone="gold">Pledge account made</Tag>;
  if (bid.existingUserId) return <Tag>Has an account · {bid.existingRole}</Tag>;
  if (!hasRegistration(bid)) return <Tag>No registration</Tag>;
  return <Tag tone="dark">Becomes a pledge</Tag>;
}

function BidPhoto({ bid }) {
  const [ref, src] = useLazyPhoto(`registration:${bid.registrationId}`, () => rushAPI.photo(bid.registrationId), Boolean(bid.hasPhoto && bid.registrationId));
  return (
    <span ref={ref} className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-navy font-display text-xs tracking-[0.08em] text-gold-light">
      {src ? <img src={src} alt="" className="h-full w-full object-cover object-[50%_30%]" /> : <span aria-hidden="true">{initials(fullName(bid))}</span>}
    </span>
  );
}

function ReviewBids({ data }) {
  const { bids } = data;
  const fresh = bids.filter(needsEmail).length;
  const existing = bids.filter((b) => b.existingUserId && !b.converted).length;
  const made = bids.filter((b) => b.converted).length;
  const state = !data.finalized ? "waiting" : data.converted.done ? "done" : null;

  return (
    <Step n={1} title="Review bids" state={state}>
      {!data.finalized ? (
        <Notice>Bid outcomes aren&apos;t saved yet. Finish the reveal on Run vote and save the outcomes, then come back here.</Notice>
      ) : bids.length === 0 ? (
        <p className="text-sm text-ink-soft">No one received a bid this season.</p>
      ) : (
        <>
          <p className="text-sm text-ink-soft">
            {plural(bids.length, "bid")}
            {fresh > 0 && ` · ${plural(fresh, "new pledge account")} to make`}
            {made > 0 && ` · ${plural(made, "pledge account")} made`}
            {existing > 0 && ` · ${existing} already ${existing === 1 ? "has an account" : "have accounts"}`}
          </p>
          {existing > 0 && <p className="text-xs text-muted">People who already have an account are left as they are. Change their role on the People page if they should be pledges.</p>}
        </>
      )}
    </Step>
  );
}

const SKIP_TEXT = {
  noEmail: "no personal email yet",
  existingAccount: "already has an account",
  alreadyConverted: "pledge account already made",
  noRegistration: "registration was deleted",
  invalid: "registration details couldn't be saved",
};

function ConvertResult({ result }) {
  const waiting = result.skipped.filter((s) => s.reason === "noEmail").length;
  const other = result.skipped.filter((s) => s.reason !== "noEmail" && s.reason !== "alreadyConverted");
  return (
    <div className="space-y-2 rounded-2xl border border-line bg-mist/50 px-4 py-3 text-sm text-ink-soft">
      <p>
        Created {plural(result.created.length, "pledge account")} for {result.pledgeClass}
        {waiting > 0 && `. ${waiting} still ${waiting === 1 ? "needs" : "need"} a personal email`}.
      </p>
      {result.created.length > 0 && (
        <ul className="space-y-1 text-xs text-muted">
          {result.created.map((c) => (
            <li key={c.rusheeId}>{fullName(c)}: signs in with {c.email}</li>
          ))}
        </ul>
      )}
      {other.length > 0 && (
        <>
          <p className="text-xs text-ink-soft">Skipped</p>
          <ul className="space-y-1 text-xs text-muted">
            {other.map((s) => (
              <li key={s.rusheeId}>{fullName(s)}: {SKIP_TEXT[s.reason] || "skipped"}{s.reason === "existingAccount" && s.email ? ` (${s.email})` : ""}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

const UNMATCHED_TEXT = {
  noEmail: "no email in this line",
  schoolEmail: "only a GT email",
  noName: "no bid with this name",
  ambiguous: "matches more than one bid",
  duplicate: "that bid or email is already in the list",
  hasAccount: "already has an account",
};

function PasteList({ seasonId, disabled, onMatched }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      const { data: res } = await rushAPI.matchBidEmails(seasonId, text);
      setResult(res.data);
      onMatched(res.data.matched);
    } catch (err) {
      setError(errorMessage(err, "Couldn't match the list."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="group rounded-2xl border border-line">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5 text-sm text-ink [&::-webkit-details-marker]:hidden">
        Paste from the VPM&apos;s list
        <ChevronDownIcon className="h-4 w-4 text-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-3 border-t border-line px-4 pb-4 pt-3">
        <p className="text-xs text-muted">One person per line: a name and an email split by a comma or a tab, or written as Name &lt;email&gt;. Either order works. Names are matched to bids and the emails go into the boxes below for you to check.</p>
        <Textarea id="close-paste" aria-label="The VPM's list of names and personal emails" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Pat Lee, pat.lee@gmail.com\nsam.ortiz@outlook.com\tSam Ortiz"} spellCheck={false} disabled={disabled || busy} />
        <Notice tone="error">{error}</Notice>
        <Button size="sm" variant="outline" onClick={run} disabled={disabled || busy || !text.trim()}>{busy ? "Matching..." : "Match names"}</Button>
        {result && (
          <div className="space-y-2 text-sm text-ink-soft">
            <p>Filled {plural(result.matched.length, "email")}.{result.unmatched.length > 0 && ` ${plural(result.unmatched.length, "line")} didn't match:`}</p>
            {result.unmatched.length > 0 && (
              <ul className="space-y-1 text-xs text-muted">
                {result.unmatched.map((u, i) => (
                  <li key={`${i}-${u.line}`} className="break-words">
                    <span className="text-ink-soft">{u.line}</span> · {UNMATCHED_TEXT[u.reason] || "not matched"}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </details>
  );
}

function BidRow({ bid, value, problem, disabled, onChange }) {
  const inputId = `close-email-${bid.rusheeId}`;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <BidPhoto bid={bid} />
      <div className="min-w-0 flex-1">
        <p className="text-sm text-ink">{fullName(bid)}</p>
        <p className="truncate text-xs text-muted">{bid.gtEmail || "No GT email"}</p>
      </div>
      {needsEmail(bid) ? (
        <div className="w-full sm:w-72">
          <label htmlFor={inputId} className="sr-only">Personal email for {fullName(bid)}</label>
          <Input id={inputId} type="email" inputMode="email" autoComplete="off" spellCheck={false} placeholder="Personal email" value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} aria-invalid={Boolean(problem)} className="h-11" />
          {problem && <p className="mt-1 text-xs text-danger">{problem}</p>}
        </div>
      ) : (
        <BidStatus bid={bid} />
      )}
    </li>
  );
}

function CreateAccounts({ season, data, onDone }) {
  const [pledgeClass, setPledgeClass] = useState(data.converted.pledgeClass || `${season.term} ${season.year}`);
  const [emails, setEmails] = useState({});
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const open = data.bids.filter(needsEmail);
  const problems = emailProblems(data.bids, emails);
  const ready = open.filter((b) => cleanEmail(emails[b.rusheeId]) && !problems[b.rusheeId]);
  const blocked = Object.keys(problems).length > 0;
  const state = data.converted.done && !open.length ? "done" : data.finalized && data.bids.length ? "next" : "waiting";

  const setEmail = (rusheeId, value) => {
    setEmails((current) => ({ ...current, [rusheeId]: value }));
    setConfirming(false);
  };

  const fill = (matched) => {
    setEmails((current) => ({ ...current, ...Object.fromEntries(matched.map((m) => [m.rusheeId, m.email])) }));
    setConfirming(false);
  };

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      const body = { pledgeClass: pledgeClass.trim(), emails: Object.fromEntries(ready.map((b) => [b.rusheeId, cleanEmail(emails[b.rusheeId])])) };
      const { data: res } = await rushAPI.convertBids(season.id, body);
      setResult(res.data);
      setConfirming(false);
      const made = new Set(res.data.created.map((c) => c.rusheeId));
      setEmails((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !made.has(id))));
      await onDone();
    } catch (err) {
      setError(errorMessage(err, "Couldn't create the pledge accounts."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Step n={2} title="Create pledge accounts" state={state}>
      <p className="text-sm text-ink-soft">
        Pledges sign in with a personal email, not their GT email. Add the personal email the VPM collected with each bid. Each account gets their name, phone and major from registration, with the GT email kept on their profile. Nobody gets an email from this.
      </p>
      {data.converted.done && (
        <p className="text-sm text-ink">
          {plural(data.converted.created, "pledge account")} made for {data.converted.pledgeClass}
          {data.converted.at && `, last run ${formatWhen(data.converted.at, ZONE)}`}
          {data.converted.existing > 0 && `. ${data.converted.existing} skipped because they already had accounts`}.
        </p>
      )}
      {result && <ConvertResult result={result} />}
      <Notice tone="error">{error}</Notice>
      {!data.finalized ? null : data.bids.length === 0 ? (
        <p className="text-sm text-muted">There are no bids, so there&apos;s nothing to create. If this was a test season, go straight to step 3.</p>
      ) : (
        <div className="space-y-4">
          <div className="max-w-xs">
            <Label htmlFor="close-pledge-class" hint="Like Spring 2027">Pledge class</Label>
            <Input id="close-pledge-class" value={pledgeClass} onChange={(e) => setPledgeClass(e.target.value)} maxLength={20} disabled={busy || confirming} />
          </div>
          {open.length > 0 && <PasteList seasonId={season.id} disabled={busy} onMatched={fill} />}
          {open.length > 0 && (
            <p className="text-sm text-ink" aria-live="polite">
              {ready.length} of {open.length} {open.length === 1 ? "has an email" : "have emails"}
              {blocked && <span className="text-danger"> · fix {plural(Object.keys(problems).length, "email")} first</span>}
            </p>
          )}
          <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line">
            {data.bids.map((b) => (
              <BidRow key={b.rusheeId} bid={b} value={emails[b.rusheeId] || ""} problem={problems[b.rusheeId]} disabled={busy} onChange={(value) => setEmail(b.rusheeId, value)} />
            ))}
          </ul>
          {!open.length ? (
            <p className="text-sm text-muted">Everyone with a bid has an account now.</p>
          ) : confirming ? (
            <div className="space-y-3 rounded-2xl border border-gold/40 bg-gold-soft/60 px-4 py-3">
              <p className="text-sm text-ink-soft">
                This creates {plural(ready.length, "pledge account")} in the {pledgeClass.trim()} pledge class.
                {ready.length < open.length && ` The other ${open.length - ready.length} wait until you add their emails.`} It&apos;s safe to run again; nobody is added twice.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setConfirming(false)} disabled={busy}>Cancel</Button>
                <Button size="sm" onClick={run} disabled={busy}>{busy ? "Creating..." : "Create accounts"}</Button>
              </div>
            </div>
          ) : (
            <Button onClick={() => setConfirming(true)} disabled={!pledgeClass.trim() || !ready.length || blocked}>
              {ready.length ? `Create ${plural(ready.length, "pledge account")}` : "Create pledge accounts"}
            </Button>
          )}
        </div>
      )}
    </Step>
  );
}

function CountList({ counts }) {
  const rows = (group) => Object.entries(counts[group] || {}).filter(([, n]) => n > 0);
  const groups = [
    { key: "resumeDb", title: "Brother app" },
    { key: "intake", title: "Rushee site" },
  ].filter((g) => rows(g.key).length);
  if (!groups.length) return <p className="text-sm text-muted">Nothing left to delete.</p>;
  return (
    <details className="rounded-2xl border border-line px-4 py-3">
      <summary className="cursor-pointer text-sm text-ink">{plural(counts.total, "record")} to delete</summary>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {groups.map((g) => (
          <div key={g.key}>
            <p className="text-xs uppercase tracking-[0.12em] text-muted">{g.title}</p>
            <dl className="mt-2 space-y-1 text-sm">
              {rows(g.key).map(([name, n]) => (
                <div key={name} className="flex justify-between gap-3">
                  <dt className="text-ink-soft">{LABELS[name] || name}</dt>
                  <dd className="tabular-nums text-ink">{n.toLocaleString()}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </details>
  );
}

function DeleteData({ season, data, onPurged }) {
  const [typed, setTyped] = useState("");
  const [skip, setSkip] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const converted = data.converted.done;
  const ready = typed === season.name && (converted || skip);
  const state = converted || !data.bids.length ? "next" : "waiting";

  const run = async () => {
    if (!ready) return;
    setBusy(true);
    setError("");
    try {
      const { data: res } = await rushAPI.purgeSeason(season.id, { confirm: typed, ...(!converted && { skipConvert: true }) });
      await onPurged(res.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't delete the rush data."));
      setBusy(false);
    }
  };

  return (
    <Step n={3} title="Delete all rush data" state={state}>
      <p className="text-sm text-ink-soft">
        This permanently deletes every registration, photo, comment, rating, PIS sheet, vote and check-in for {season.name}, in the brother app and on the rushee site. The rushee site stops showing this season. Pledge accounts stay. This can&apos;t be undone.
      </p>
      <CountList counts={data.counts} />
      {converted ? (
        <p className="text-xs text-muted">Afterwards only a closed record of the season stays: its name, when it closed and how many pledge accounts were made.</p>
      ) : (
        <label className="flex min-h-11 items-start gap-3 rounded-2xl border border-line px-4 py-3 text-sm text-ink">
          <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} disabled={busy} className="mt-0.5 h-5 w-5 shrink-0 accent-navy" />
          <span>
            This is a test season and no pledge accounts should be made. Skip step 2 and delete the season completely.
          </span>
        </label>
      )}
      <p className="text-xs text-muted">If you want to reuse this season&apos;s nights, form or criteria, start next season as a copy of it first. Its settings are deleted too.</p>
      <div className="max-w-sm">
        <Label htmlFor="close-confirm">Type <span className="text-ink">{season.name}</span> to confirm</Label>
        <Input id="close-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} disabled={busy || (!converted && !skip)} />
      </div>
      <Notice tone="error">{error}</Notice>
      <Button variant="danger" onClick={run} disabled={!ready || busy}>{busy ? "Deleting..." : "Delete all rush data"}</Button>
    </Step>
  );
}

function ClosedRecord({ season, data }) {
  const deleted = data.deleted?.total || 0;
  return (
    <section className={`${card} space-y-4`}>
      <div className="flex flex-wrap items-center gap-3">
        <h3 className={`${sectionTitle} flex-1`}>Season closed</h3>
        <Tag>Closed</Tag>
      </div>
      <p className="text-sm text-ink-soft">
        All rush data for {season.name} was deleted on {formatWhen(data.purgedAt, ZONE)}
        {deleted > 0 && ` (${deleted.toLocaleString()} records)`}.
      </p>
      {data.converted.done && (
        <p className="text-sm text-ink-soft">
          {plural(data.converted.created, "pledge account")} made for {data.converted.pledgeClass}
          {data.converted.at && ` on ${formatWhen(data.converted.at, ZONE)}`}.
        </p>
      )}
      {data.counts.total > 0 && (
        <>
          <Notice>Some data for this season is still here. Running the delete again finishes it.</Notice>
          <CountList counts={data.counts} />
        </>
      )}
    </section>
  );
}

export default function CloseTab({ season, onSaved, onDeleted }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const { data: res } = await rushAPI.closePreview(season.id);
      setData(res.data);
      setError("");
    } catch (err) {
      setError(errorMessage(err, "Couldn't load the season close."));
    }
  }, [season.id]);

  useEffect(() => {
    load();
  }, [load]);

  const purged = async (result) => {
    if (result.removed) {
      onDeleted(`Deleted ${season.name} and all of its rush data.`);
      return;
    }
    const { data: res } = await rushAPI.season(season.id);
    onSaved(res.data, `Closed ${season.name}. All of its rush data was deleted.`);
  };

  if (!data) return error ? <Notice tone="error">{error}</Notice> : <Spinner />;
  if (data.purgedAt) {
    return (
      <div className="space-y-6">
        <ClosedRecord season={season} data={data} />
        {data.counts.total > 0 && <DeleteData season={season} data={data} onPurged={purged} />}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="space-y-2 px-1">
        <p className="text-sm text-ink-soft">
          After rush, once the new pledge class has accounts, every bit of rush data is deleted. Go through these steps in order. Nothing is deleted until you finish step 3.
        </p>
        {season.status === "live" && <p className="text-sm text-muted">This season is still live. Deleting its data also closes it for rushees.</p>}
      </section>
      <Notice tone="error">{error}</Notice>
      <ReviewBids data={data} />
      <CreateAccounts season={season} data={data} onDone={load} />
      <DeleteData season={season} data={data} onPurged={purged} />
    </div>
  );
}
