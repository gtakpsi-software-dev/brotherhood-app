"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { QrCodeIcon } from "@heroicons/react/24/outline";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import ProtectedRoute from "@/components/ProtectedRoute";
import CheckedIn from "@/components/rush/CheckedIn";
import LiveGate from "@/components/rush/LiveGate";
import RusheePhoto from "@/components/rush/RusheePhoto";
import { fullName } from "@/components/rush/rushFormat";
import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";

const NOT_FOUND = 404;
const SCAN_HREF = "/rush/checkin?mode=scan";

function ScanNext() {
  return (
    <Button href={SCAN_HREF} size="sm" variant="outline" className="min-h-12 w-full">
      <QrCodeIcon className="h-5 w-5" aria-hidden />
      Scan the next one in the app
    </Button>
  );
}
const DOOR_ONLY = {
  title: "No check-in access",
  description: "Checking rushees in is for brothers. Ask the rush chair if you think this is wrong.",
};

function Scan({ live }) {
  const { token } = useParams();
  const { season } = live;
  const [state, setState] = useState({ loading: true, data: null, error: "", unknown: false });
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    rushAPI
      .checkinToken(token)
      .then(({ data }) => setState({ loading: false, data: data.data, error: "", unknown: false }))
      .catch((err) =>
        setState({ loading: false, data: null, unknown: err.response?.status === NOT_FOUND, error: errorMessage(err, "Couldn't look up this code.") })
      );
  }, [token]);

  const checkIn = async () => {
    setBusy(true);
    setError("");
    try {
      const { data } = await rushAPI.checkIn({ rusheeId: state.data.rushee.id, method: "qr" });
      setResult(data.data);
    } catch (err) {
      setError(errorMessage(err, "Couldn't check them in. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const { loading, data, unknown } = state;
  if (loading) return <Spinner className="flex-1" />;
  if (!data) {
    return (
      <div className="mx-auto w-full max-w-md flex-1 px-5 py-12">
        <EmptyState
          title={unknown ? "Unknown QR code" : "Couldn't load"}
          description={unknown ? "This code isn't for this rush. Ask them to reopen their page on the rush site, or find them by name." : state.error}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button href={SCAN_HREF}>Scan in the app</Button>
              <Button href="/rush/checkin" variant="outline">Search by name</Button>
            </div>
          }
        />
      </div>
    );
  }

  const { rushee, night } = data;
  const record = result?.checkedIn || data.checkedIn;
  const facts = [rushee.pronouns, rushee.major, rushee.classYear && `${rushee.classYear} year`].filter(Boolean).join(" · ");

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 pb-8 pt-5">
      <p className="text-center text-xs font-semibold uppercase tracking-[0.2em] text-gold-deep">{night ? `Check-in · ${night.name}` : "Check-in"}</p>
      <div className="mx-auto mt-4 w-full max-w-[12rem] sm:max-w-[17rem]">
        <RusheePhoto rushee={rushee} eager className="aspect-[4/5] w-full rounded-[28px] text-5xl shadow-sm" />
      </div>
      <h1 className="mt-5 text-center font-display text-2xl uppercase tracking-[0.08em] text-navy">{fullName(rushee)}</h1>
      {facts && <p className="mt-1 text-center text-sm text-ink-soft">{facts}</p>}
      {rushee.rushNumber && <p className="mt-1 text-center text-sm text-muted">Rushee #{rushee.rushNumber}</p>}
      <div className="mt-6 space-y-3">
        <Notice tone="error">{error}</Notice>
        {(result?.notInvited ?? data.notInvited) && <Notice>Not on the closed night invite list. You can still check them in.</Notice>}
        {record ? (
          <CheckedIn season={season} record={record} already={!result || result.alreadyCheckedIn} />
        ) : night ? (
          <Button size="lg" className="min-h-20 w-full text-xl shadow-md" onClick={checkIn} disabled={busy}>
            {busy ? "Checking in..." : "Check in"}
          </Button>
        ) : (
          <Notice>Check-in is closed right now. It opens 30 minutes before a night starts.</Notice>
        )}
        <ScanNext />
      </div>
      <div className="mt-auto flex justify-center gap-2 pt-8">
        <Button href="/rush/checkin" size="sm" variant="outline">Door list</Button>
        <Button href={`/rush/${rushee.id}`} size="sm" variant="ghost">Rushee page</Button>
      </div>
    </div>
  );
}

export default function CheckinTokenPage() {
  return (
    <ProtectedRoute role="brother">
      <LiveGate permission="rush.checkin" denied={DOOR_ONLY}>{(live) => <Scan live={live} />}</LiveGate>
    </ProtectedRoute>
  );
}
