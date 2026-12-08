"use client";

import { useEffect, useState } from "react";
import { permissionsAPI, usersAPI } from "@/lib/api";
import { useAuth } from "@/lib/AuthContext";
import { errorMessage } from "@/lib/feedbackFormat";
import AdminWrapper from "@/components/ui/AdminWrapper";
import Hero from "@/components/feedback/Hero";
import Tabs from "@/components/feedback/Tabs";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";
import AdminsTab from "@/components/permissions/AdminsTab";
import AuditTab from "@/components/permissions/AuditTab";
import GroupsTab from "@/components/permissions/GroupsTab";
import PreviewTab from "@/components/permissions/PreviewTab";

const TABS = [
  { key: "groups", label: "Groups" },
  { key: "admins", label: "Admins" },
  { key: "preview", label: "Preview as" },
  { key: "audit", label: "Audit log" },
];

function PermissionsPage() {
  const { user, isOwner } = useAuth();
  const [tab, setTab] = useState("groups");
  const [registry, setRegistry] = useState(null);
  const [groups, setGroups] = useState(null);
  const [people, setPeople] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isOwner) return;
    Promise.all([permissionsAPI.registry(), permissionsAPI.groups(), usersAPI.list()])
      .then(([r, g, u]) => {
        setRegistry(r.data.data);
        setGroups(g.data.data);
        setPeople(u.data.data);
      })
      .catch((err) => setError(errorMessage(err, "Couldn't load permissions.")));
  }, [isOwner]);

  const active = (people || []).filter((p) => p.isActive);
  const ready = registry && groups && people;
  const admins = active.filter((p) => p.role === "admin").length;

  return (
    <>
      <Hero eyebrow="Owner" title="Permissions" description="Give directorships what they need without making everyone an admin. Changes reach everyone within about 30 seconds." />
      {isOwner && ready && <Tabs tabs={TABS.map((t) => ({ ...t, count: t.key === "groups" ? groups.length : t.key === "admins" ? admins : 0 }))} value={tab} onChange={setTab} />}
      <section className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-5 py-6 sm:px-8 sm:py-8">
        {!isOwner ? (
          <Notice tone="error">Only owners can change permissions.</Notice>
        ) : error ? (
          <Notice tone="error">{error}</Notice>
        ) : !ready ? (
          <Spinner />
        ) : (
          <>
            {tab === "groups" && <GroupsTab registry={registry} groups={groups} people={active} onGroups={setGroups} />}
            {tab === "admins" && <AdminsTab people={people} selfId={user?.id} onPeople={setPeople} />}
            {tab === "preview" && <PreviewTab registry={registry} people={active} />}
            {tab === "audit" && <AuditTab />}
          </>
        )}
      </section>
    </>
  );
}

export default function Permissions() {
  return (
    <AdminWrapper>
      <PermissionsPage />
    </AdminWrapper>
  );
}
