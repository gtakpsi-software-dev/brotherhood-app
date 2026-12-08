"use client";

import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";
import RushLocked from "./RushLocked";
import useLive from "./useLive";

const page = "mx-auto w-full max-w-2xl flex-1 px-5 py-16 sm:px-8";

export default function LiveGate({ permission = "rush.view", denied, children }) {
  const { loading, off, error, live, refresh } = useLive();

  if (loading) return <Spinner className="flex-1" />;
  if (off) return <RushLocked reason="off" />;
  if (!live) return <div className={page}><Notice tone="error">{error}</Notice></div>;
  if (!live.season) {
    return (
      <div className={page}>
        <EmptyState
          title="Rush isn't live"
          description="Rushee pages, comments and check-in open here once the rush chair publishes the season."
          action={live.canManage ? <Button href="/rush/admin">Open rush admin</Button> : <Button href="/" variant="outline">Home</Button>}
        />
      </div>
    );
  }
  if (!live.can(permission)) {
    return (
      <div className={page}>
        <EmptyState
          title={denied?.title || "No access"}
          description={denied?.description || "Ask the rush chair if you need this."}
          action={<Button href="/rush" variant="outline">Back to rush</Button>}
        />
      </div>
    );
  }
  return children(live, refresh);
}
