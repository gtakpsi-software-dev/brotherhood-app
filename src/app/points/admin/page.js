"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { pointsAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import Hero from "@/components/feedback/Hero";
import Tabs from "@/components/feedback/Tabs";
import AddPointsModal from "@/components/points/AddPointsModal";
import BulkAddModal from "@/components/points/BulkAddModal";
import EntriesModal from "@/components/points/EntriesModal";
import EntryList from "@/components/points/EntryList";
import FeatureOff from "@/components/points/FeatureOff";
import PointsTable from "@/components/points/PointsTable";
import SetupTab from "@/components/points/SetupTab";
import { isFeatureOff } from "@/components/points/pointsText";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import { PillSelect } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const LOCKED = { title: "Points officers only", description: "Ask the points chair or an admin if you need to see everyone's points." };

function Activity({ semesterId, canManage, version, onChanged }) {
  const [entries, setEntries] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const { data } = await pointsAPI.recent(semesterId);
      setEntries(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't load recent changes."));
    }
  }, [semesterId]);

  useEffect(() => {
    load();
  }, [load, version]);

  if (!entries) return error ? <Notice tone="error">{error}</Notice> : <Spinner />;
  return (
    <section className="overflow-hidden rounded-[30px] border border-line bg-paper">
      <p className="border-b border-line px-5 py-4 text-xs font-semibold uppercase tracking-[0.18em] text-ink-soft">Latest adjustments</p>
      <EntryList
        entries={entries}
        canManage={canManage}
        showMember
        empty="No adjustments yet this semester."
        onChanged={() => {
          load();
          onChanged();
        }}
      />
    </section>
  );
}

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function PointsAdmin() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const requested = params.get("semester") || "";
  const [can, setCan] = useState(null);
  const [off, setOff] = useState(false);
  const [setup, setSetup] = useState(null);
  const [table, setTable] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState(null);
  const [version, setVersion] = useState(0);

  const tabs = [{ key: "table", label: "Table" }, { key: "activity", label: "Activity" }, ...(can?.manage ? [{ key: "setup", label: "Setup" }] : [])];
  const tab = tabs.some((t) => t.key === params.get("tab")) ? params.get("tab") : "table";

  const go = (changes) => {
    const next = new URLSearchParams(params.toString());
    Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
    if (next.get("tab") === "table") next.delete("tab");
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  useEffect(() => {
    pointsAPI
      .me()
      .then(({ data }) => setCan(data.data.can))
      .catch((err) => (isFeatureOff(err) ? setOff(true) : setError(errorMessage(err, "Couldn't check your access."))));
  }, []);

  const loadSetup = useCallback(async () => {
    const { data } = await pointsAPI.semesters();
    setSetup(data.data);
    return data.data;
  }, []);

  const loadTable = useCallback(async () => {
    try {
      let semester = requested;
      if (!semester) {
        const { data } = await pointsAPI.semesters();
        const list = data.data.semesters;
        semester = (list.find((s) => s.status === "active") || list[0])?.id;
      }
      if (!semester) return setTable({ empty: true });
      const { data } = await pointsAPI.table(semester);
      setTable(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't load the points table."));
    }
  }, [requested]);

  useEffect(() => {
    if (!can?.view) return;
    loadSetup().catch((err) => setError(errorMessage(err, "Couldn't load semesters.")));
    loadTable();
  }, [can, loadSetup, loadTable]);

  const refresh = () => {
    setVersion((v) => v + 1);
    loadTable();
    loadSetup().catch(() => {});
  };

  const exportCsv = async () => {
    setError("");
    try {
      const { data } = await pointsAPI.exportCsv(table.semester.id);
      download(data, `points-${table.semester.label.toLowerCase().replace(/\s+/g, "-")}.csv`);
    } catch (err) {
      setError(errorMessage(err, "Couldn't export. Try again in a minute."));
    }
  };

  const saved = (message) => {
    setModal(null);
    setNotice(message);
    refresh();
  };

  if (off) return <FeatureOff what="Points" />;
  if (can && !can.view) {
    return (
      <div className="mx-auto w-full max-w-2xl flex-1 px-5 py-16 sm:px-8">
        <EmptyState {...LOCKED} action={<Button href="/points" variant="outline">My points</Button>} />
      </div>
    );
  }

  const semester = table?.semester || null;
  const selected = setup?.semesters.find((s) => s.id === semester?.id) || null;
  const people = (table?.rows || []).map((r) => ({ id: r.id, firstName: r.firstName, lastName: r.lastName, role: r.role }));
  const categories = table?.categories || [];
  const modalProps = { semesterId: semester?.id, people, categories, onClose: () => setModal(null), onSaved: saved };

  let body;
  if (!can || !table) body = error ? null : <Spinner />;
  else if (table.empty && tab !== "setup") {
    body = (
      <EmptyState
        title="No points semester yet"
        description="Set up the semester's requirements and categories to start the table."
        action={can.manage ? <Button onClick={() => go({ tab: "setup" })}>Set up a semester</Button> : null}
      />
    );
  } else if (tab === "setup") {
    body = setup ? (
      <SetupTab
        setup={setup}
        semester={selected}
        onChanged={refresh}
        onCreated={(created) => {
          setNotice(`${created.label} created.`);
          go({ semester: created.id, tab: "setup" });
          refresh();
        }}
      />
    ) : (
      <Spinner />
    );
  } else if (tab === "activity") {
    body = <Activity semesterId={semester.id} canManage={can.manage} version={version} onChanged={refresh} />;
  } else {
    body = (
      <PointsTable
        table={table}
        onCell={(member, column) => setModal({ type: "entries", member, column })}
        onMember={(member) => setModal({ type: "entries", member, column: null })}
      />
    );
  }

  return (
    <>
      <Hero eyebrow={semester ? `Points · ${semester.label}${semester.status === "closed" ? " · Closed" : ""}` : "Points"} title="Chapter points">
        {setup?.semesters?.length > 1 && (
          <PillSelect aria-label="Semester" value={semester?.id || ""} onChange={(e) => go({ semester: e.target.value })}>
            {setup.semesters.map((s) => (
              <option key={s.id} value={s.id}>{s.label}{s.status === "active" ? " (current)" : ""}</option>
            ))}
          </PillSelect>
        )}
      </Hero>
      {can && <Tabs tabs={tabs} value={tab} onChange={(key) => go({ tab: key })} />}
      <div className="mx-auto w-full max-w-7xl flex-1 space-y-4 px-5 py-5 sm:px-8 sm:py-6">
        <Notice tone="error">{error}</Notice>
        {notice && (
          <Notice tone="success">
            <span className="flex items-center justify-between gap-3">
              {notice}
              <button type="button" onClick={() => setNotice("")} className="text-xs underline">Dismiss</button>
            </span>
          </Notice>
        )}
        {can?.manage && semester && tab === "table" && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setModal({ type: "add" })}>Add points</Button>
            <Button size="sm" variant="outline" onClick={() => setModal({ type: "bulk" })}>Bulk add</Button>
            <Button size="sm" variant="outline" onClick={() => setModal({ type: "directorship" })}>Directorship</Button>
            <Button size="sm" variant="ghost" onClick={exportCsv} className="sm:ml-auto">Export CSV</Button>
          </div>
        )}
        {body}
      </div>
      {modal?.type === "entries" && (
        <EntriesModal semesterId={semester.id} member={modal.member} column={modal.column} canManage={can.manage} onClose={() => setModal(null)} onChanged={refresh} />
      )}
      {modal?.type === "add" && <AddPointsModal mode="manual" {...modalProps} />}
      {modal?.type === "directorship" && <AddPointsModal mode="directorship" {...modalProps} />}
      {modal?.type === "bulk" && <BulkAddModal {...modalProps} />}
    </>
  );
}

export default function PointsAdminPage() {
  return (
    <ProtectedRoute role="brother">
      <Suspense fallback={<Spinner />}>
        <PointsAdmin />
      </Suspense>
    </ProtectedRoute>
  );
}
