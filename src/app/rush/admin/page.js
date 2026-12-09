"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { rushAPI } from "@/lib/api";
import { useAuth } from "@/lib/AuthContext";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import Hero from "@/components/feedback/Hero";
import Tabs from "@/components/feedback/Tabs";
import BidcomTab from "@/components/rush/BidcomTab";
import CloseTab from "@/components/rush/CloseTab";
import CommentsTab from "@/components/rush/CommentsTab";
import FormTab from "@/components/rush/FormTab";
import NewSeasonModal from "@/components/rush/NewSeasonModal";
import PisTab from "@/components/rush/PisTab";
import PublishTab from "@/components/rush/PublishTab";
import RegistrationsTab from "@/components/rush/RegistrationsTab";
import RushLocked from "@/components/rush/RushLocked";
import SeasonTab from "@/components/rush/SeasonTab";
import SortingTab from "@/components/rush/SortingTab";
import VotingTab from "@/components/rush/VotingTab";
import { STATUS_LABEL } from "@/components/rush/seasonText";
import useRushAccess from "@/components/rush/useRushAccess";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import { PillSelect } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const TABS = [
  { key: "season", label: "Season", needs: ["rush.manage"] },
  { key: "form", label: "Form", needs: ["rush.manage"] },
  { key: "comments", label: "Rush nights & comments", needs: ["rush.manage", "rush.release"] },
  { key: "bidcom", label: "Bid committee", needs: ["rush.bidcom.manage", "rush.release"] },
  { key: "sorting", label: "Sorting", needs: ["rush.manage"] },
  { key: "voting", label: "Voting", needs: ["rush.manage"] },
  { key: "pis", label: "PIS", needs: ["rush.pis.manage"] },
  { key: "publish", label: "Publish", needs: ["rush.manage"] },
  { key: "registrations", label: "Registrations", needs: ["rush.pii"] },
  { key: "close", label: "Close season", needs: ["rush.manage"], adminOnly: true },
];

const ADMIN_TIER = ["rush.manage", "rush.pis.manage", "rush.release", "rush.bidcom.manage", "rush.pii", "rush.vote.run"];

const allowedTabs = (permissions, closed, isAdmin) =>
  TABS.filter((t) => (!closed || t.key === "close") && t.needs.some((p) => permissions[p]) && (!t.adminOnly || isAdmin));

const pickSeason = (seasons, requested) =>
  seasons.find((s) => s.id === requested) || seasons.find((s) => s.status === "live") || seasons[0] || null;

function TabBody({ tab, season, permissions, onSaved, onDeleted }) {
  const version = `${season.id}-${season.updatedAt}`;
  if (!tab && season.purgedAt) return <Notice tone="info">{season.name} is closed and its rush data was deleted.</Notice>;
  if (!tab) return <Notice tone="info">You run bid votes from <Link className="underline" href="/rush/vote/run">Run vote</Link>. Nothing else here is yours to change.</Notice>;
  if (tab === "bidcom") return <BidcomTab key={season.id} season={season} permissions={permissions} onSaved={onSaved} />;
  if (tab === "sorting") return <SortingTab key={version} season={season} onSaved={onSaved} />;
  if (tab === "voting") return <VotingTab key={version} season={season} onSaved={onSaved} />;
  if (tab === "form") return <FormTab key={version} season={season} onSaved={onSaved} />;
  if (tab === "comments") return <CommentsTab key={version} season={season} onSaved={onSaved} />;
  if (tab === "pis") return <PisTab key={season.id} season={season} onSaved={onSaved} />;
  if (tab === "publish") return <PublishTab key={season.id} season={season} onSaved={onSaved} />;
  if (tab === "registrations") return <RegistrationsTab key={season.id} season={season} />;
  if (tab === "close") return <CloseTab key={version} season={season} onSaved={onSaved} onDeleted={onDeleted} />;
  return <SeasonTab key={version} season={season} onSaved={onSaved} onDeleted={onDeleted} />;
}

function RushAdmin({ permissions }) {
  const { isAdmin } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [seasons, setSeasons] = useState(null);
  const [season, setSeason] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [creating, setCreating] = useState(false);
  const selectedId = seasons ? pickSeason(seasons, params.get("season"))?.id : null;

  const loadSeasons = useCallback(async () => {
    try {
      const { data } = await rushAPI.seasons();
      setSeasons(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't load rush seasons."));
    }
  }, []);

  useEffect(() => {
    loadSeasons();
  }, [loadSeasons]);

  useEffect(() => {
    if (!selectedId) return undefined;
    let cancelled = false;
    rushAPI
      .season(selectedId)
      .then(({ data }) => !cancelled && setSeason(data.data))
      .catch((err) => !cancelled && setError(errorMessage(err, "Couldn't load that season.")));
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const go = (changes) => {
    const next = new URLSearchParams(params.toString());
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    if (next.get("tab") === "season") next.delete("tab");
    const query = next.toString();
    setNotice("");
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const saved = (next, message) => {
    setSeason(next);
    setNotice(message);
    loadSeasons();
  };

  const created = (next) => {
    setCreating(false);
    setSeason(next);
    loadSeasons().then(() => go({ season: next.id, tab: "season" }));
  };

  const deleted = (message) => {
    setSeason(null);
    loadSeasons().then(() => {
      go({ season: null, tab: "season" });
      setNotice(message);
    });
  };

  const current = season && season.id === selectedId ? season : null;
  const tabs = allowedTabs(permissions, Boolean(current?.purgedAt), isAdmin);
  const tab = tabs.some((t) => t.key === params.get("tab")) ? params.get("tab") : tabs[0]?.key;
  const eyebrow = current ? `Rush · ${current.name} · ${STATUS_LABEL[current.status]}` : "Rush";

  let body;
  if (!seasons) body = error ? null : <Spinner />;
  else if (!seasons.length) {
    body = (
      <EmptyState
        title="No rush seasons yet"
        description="Start a season to set its dates, the rushee form and PIS slots, then publish it to the rushee site."
        action={permissions["rush.manage"] ? <Button onClick={() => setCreating(true)}>Start a season</Button> : null}
      />
    );
  } else if (!current) body = error ? null : <Spinner />;
  else body = <TabBody tab={tab} season={current} permissions={permissions} onSaved={saved} onDeleted={deleted} />;

  return (
    <>
      <Hero eyebrow={eyebrow} title="Rush admin" description="Set up the season, publish it to the rushee site and see who registered.">
        {seasons?.length > 0 && (
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <label htmlFor="season-pick" className="sr-only">Season</label>
            <PillSelect id="season-pick" value={selectedId || ""} onChange={(e) => go({ season: e.target.value })} className="min-w-0 flex-1 sm:flex-none">
              {seasons.map((s) => (
                <option key={s.id} value={s.id}>{s.name} · {STATUS_LABEL[s.status]}</option>
              ))}
            </PillSelect>
            {permissions["rush.manage"] && <Button size="sm" variant="gold" onClick={() => setCreating(true)}>New season</Button>}
          </div>
        )}
      </Hero>
      {current && <Tabs tabs={tabs} value={tab} onChange={(key) => go({ tab: key })} />}
      <div className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-5 py-4 sm:px-8 sm:py-8">
        <Notice tone="success">{notice}</Notice>
        <Notice tone="error">{error}</Notice>
        {body}
      </div>
      <NewSeasonModal open={creating} seasons={seasons || []} onCreated={created} onClose={() => setCreating(false)} />
    </>
  );
}

function RushAdminGate() {
  const { loading, off, permissions, error } = useRushAccess();
  const canAdmin = ADMIN_TIER.some((p) => permissions[p]);
  if (loading) return <Spinner className="flex-1" />;
  if (off) return <RushLocked reason="off" />;
  if (!canAdmin) {
    return error ? (
      <div className="mx-auto w-full max-w-2xl flex-1 px-5 py-16 sm:px-8"><Notice tone="error">{error}</Notice></div>
    ) : (
      <RushLocked reason="admins" action={<Button href="/rush" variant="outline">Back to rush</Button>} />
    );
  }
  return (
    <Suspense fallback={<Spinner />}>
      <RushAdmin permissions={permissions} />
    </Suspense>
  );
}

export default function RushAdminPage() {
  return (
    <ProtectedRoute role="brother">
      <RushAdminGate />
    </ProtectedRoute>
  );
}
