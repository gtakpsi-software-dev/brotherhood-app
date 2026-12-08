"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { feedbackAPI } from "@/lib/api";
import { pledgeProgramAPI } from "@/lib/pledgeProgramApi";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import AlumniTab from "@/components/feedback/AlumniTab";
import ApprovalsTab from "@/components/feedback/ApprovalsTab";
import Hero from "@/components/feedback/Hero";
import OverviewTab from "@/components/feedback/OverviewTab";
import PlanTab from "@/components/feedback/PlanTab";
import SummariesTab from "@/components/feedback/SummariesTab";
import SetBigsTab from "@/components/bigs/SetBigsTab";
import MockTab from "@/components/pledge/MockTab";
import SessionsTab from "@/components/pledge/SessionsTab";
import TasksTab from "@/components/pledge/TasksTab";
import Tabs from "@/components/feedback/Tabs";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";
import { useAuth } from "@/lib/AuthContext";

const TAB_KEYS = ["overview", "plan", "approvals", "alumni", "summaries", "bigs", "tasks", "sessions", "mock"];
const PROGRAM_TABS = ["tasks", "sessions", "mock"];
const NO_PLAN = 409;

const activeTerm = (payload) => {
  if (Array.isArray(payload)) return payload.find((t) => t.active) || null;
  if (payload && Array.isArray(payload.terms)) return payload.terms.find((t) => t.active) || null;
  return payload || null;
};

function PledgeEd() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [state, setState] = useState({ loading: true, dashboard: null, term: null, weeks: [], error: "" });
  const [notice, setNotice] = useState("");
  const [program, setProgram] = useState(null);
  const { hasFeature, user, canPledgeEd } = useAuth();
  const programOn = hasFeature("pledgeProgram") && Boolean(user?.canPledgeProgram);
  const requested = TAB_KEYS.includes(params.get("tab")) ? params.get("tab") : null;
  const tab = (PROGRAM_TABS.includes(requested) ? programOn && requested : canPledgeEd && requested) || (canPledgeEd ? "overview" : "tasks");

  useEffect(() => {
    if (!programOn) return;
    pledgeProgramAPI.overview().then(({ data }) => setProgram(data.data)).catch(() => setProgram(null));
  }, [programOn, tab]);

  const load = useCallback(async () => {
    if (!canPledgeEd) return setState((s) => ({ ...s, loading: false }));
    const [dashboard, terms, weeks] = await Promise.allSettled([feedbackAPI.dashboard(), feedbackAPI.terms(), feedbackAPI.weeks()]);
    const failed = [dashboard, terms, weeks].find((r) => r.status === "rejected" && r.reason?.response?.status !== NO_PLAN);
    const term = terms.status === "fulfilled" ? activeTerm(terms.value.data.data) : null;
    setState({
      loading: false,
      dashboard: dashboard.status === "fulfilled" ? dashboard.value.data.data : null,
      term,
      weeks: term && weeks.status === "fulfilled" ? weeks.value.data.data?.weeks || [] : [],
      error: failed ? errorMessage(failed.reason, "Couldn't load the pledge ed dashboard.") : "",
    });
  }, [canPledgeEd]);

  useEffect(() => {
    load();
  }, [load]);

  const setTab = (next) => {
    setNotice("");
    router.replace(next === "overview" ? pathname : `${pathname}?tab=${next}`, { scroll: false });
  };

  const changed = (message) => {
    setNotice(message);
    load();
  };

  const { loading, dashboard, term, weeks, error } = state;
  const tabs = [
    ...(canPledgeEd
      ? [
          { key: "overview", label: "Overview" },
          { key: "plan", label: "Plan" },
          { key: "approvals", label: "Virtual approvals", count: dashboard?.pendingVirtual || 0 },
          { key: "alumni", label: "Alumni 1:1s" },
          ...(hasFeature("aiSummaries") ? [{ key: "summaries", label: "Summaries" }] : []),
          ...(hasFeature("familyTree") ? [{ key: "bigs", label: "Bigs" }] : []),
        ]
      : []),
    ...(programOn
      ? [
          { key: "tasks", label: "Tasks", count: program?.tasks?.toReview || 0 },
          { key: "sessions", label: "Feedback sessions", count: program?.sessions?.live || 0 },
          { key: "mock", label: "Mock interviews", count: program?.mock?.overdue || 0 },
        ]
      : []),
  ];

  let body;
  if (tab === "tasks") body = <TasksTab />;
  else if (tab === "sessions") body = <SessionsTab />;
  else if (tab === "mock") body = <MockTab />;
  else if (loading) body = <Spinner />;
  else if (tab === "plan") body = <PlanTab term={term} weeks={weeks} onChanged={changed} />;
  else if (tab === "approvals") body = <ApprovalsTab onChanged={changed} />;
  else if (tab === "alumni") body = <AlumniTab onChanged={changed} />;
  else if (tab === "bigs" && hasFeature("familyTree")) body = <SetBigsTab />;
  else if (tab === "summaries" && hasFeature("aiSummaries")) body = <SummariesTab weeks={weeks} pledges={dashboard?.pledges || []} />;
  else body = <OverviewTab data={dashboard} onChanged={changed} goToPlan={() => setTab("plan")} />;

  const termLabel = term ? `${term.term} ${term.year}` : program?.term?.label || "No semester plan yet";
  const onProgram = PROGRAM_TABS.includes(tab);

  return (
    <>
      <Hero
        eyebrow={`Pledge ed · ${termLabel}`}
        title={onProgram ? "Pledge program" : "Pledge 1:1s"}
        description={
          onProgram
            ? "Tasks and hand-ins, scribed feedback sessions and mock interviews. Pledges see feedback only after you release it."
            : "Weekly progress, averages and combined summaries for every pledge. Individual 1:1s stay with the brother who wrote them."
        }
      />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      <div className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-5 py-4 sm:px-8 sm:py-8">
        {notice && <Notice tone="success">{notice}</Notice>}
        <Notice tone="error">{error}</Notice>
        {body}
      </div>
    </>
  );
}

export default function PledgeEdPage() {
  return (
    <ProtectedRoute role="pledgeLead">
      <Suspense fallback={<Spinner />}>
        <PledgeEd />
      </Suspense>
    </ProtectedRoute>
  );
}
