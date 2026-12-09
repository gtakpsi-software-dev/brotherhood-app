"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMe } from "@/components/MeShell";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Notice from "@/components/ui/Notice";
import { api, clearToken } from "@/lib/api";
import { formatPhone } from "@/lib/season";
import usePhotoUrl from "@/lib/usePhotoUrl";

function InfoList({ registration }) {
  const rows = [
    ["Name", `${registration.firstName} ${registration.lastName}`],
    ["Phone", formatPhone(registration.phone)],
    ["Where you live", registration.housing],
    ["Major", registration.major],
    ["Pronouns", registration.pronouns || "Not shared"],
    ["Class year", registration.classYear],
    ["Heard about rush from", registration.exposure],
  ];
  return (
    <dl className="divide-y divide-line">
      {rows.map(([label, value]) => (
        <div key={label} className="grid gap-0.5 py-3 first:pt-0 last:pb-0 sm:grid-cols-[11rem_1fr] sm:gap-4">
          <dt className="text-xs uppercase tracking-[0.14em] text-muted">{label}</dt>
          <dd className="break-words text-ink">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Availability({ season, registration }) {
  const picked = registration.pis?.availability?.length || 0;
  const editable = registration.pisEditable;
  const flexMinutes = season?.pis?.flexWindowMinutes || 30;

  let summary;
  if (!editable) summary = picked ? "Your times are saved." : "Picking times is closed.";
  else if (!picked) summary = "No times picked yet.";
  else summary = [`${picked === 1 ? "1 time" : `${picked} times`} picked`, registration.pis.flexWindow && `flex ±${flexMinutes} min`].filter(Boolean).join(" · ");

  return (
    <Card
      title="Interview availability"
      action={
        editable && (
          <Button href="/me/pis" variant="ghost" size="sm" className="-my-2 -mr-3">
            {picked ? "Change" : "Pick times"}
          </Button>
        )
      }
    >
      <p className="text-ink-soft">{summary}</p>
    </Card>
  );
}

function Withdraw({ onDone }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const withdraw = async () => {
    setBusy(true);
    setError("");
    try {
      await api.withdraw();
      clearToken();
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  if (!confirming) {
    return (
      <Button variant="danger-outline" onClick={() => setConfirming(true)} className="w-full sm:w-auto">
        Withdraw from rush
      </Button>
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border border-danger/20 bg-danger/5 p-4" role="group" aria-label="Confirm withdrawal">
      <p className="text-sm leading-relaxed text-ink">
        This withdraws you from rush and permanently deletes your registration, photo and any interview times. It can&apos;t be undone.
      </p>
      <Notice tone="error">{error}</Notice>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button variant="danger" onClick={withdraw} disabled={busy} className="w-full sm:w-auto">
          {busy ? "Deleting..." : "Yes, delete everything"}
        </Button>
        <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy} className="w-full sm:w-auto">
          Keep my registration
        </Button>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  const router = useRouter();
  const { season, email, registration, readOnly, canEdit, onWithdrawn } = useMe();
  const photoUrl = usePhotoUrl(registration.hasPhoto, registration.photo?.updatedAt);

  const signOut = () => {
    clearToken();
    router.replace("/");
  };

  return (
    <div className="space-y-5">
      <Card title="Photo">
        <div className="flex items-center gap-5">
          <div className="h-28 w-21 shrink-0 overflow-hidden rounded-2xl bg-mist ring-1 ring-line">
            {photoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photoUrl} alt="Your rush photo" className="h-full w-full object-cover" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm text-ink-soft">{registration.hasPhoto ? "Brothers see this photo during rush." : "No photo yet."}</p>
            {!readOnly && (
              <Button href="/me/photo" variant="outline" size="sm" className="mt-3">
                {registration.hasPhoto ? "Change photo" : "Add photo"}
              </Button>
            )}
          </div>
        </div>
      </Card>

      <Card
        title="Your info"
        action={
          canEdit && (
            <Button href="/me/edit" variant="ghost" size="sm" className="-my-2 -mr-3">
              Edit
            </Button>
          )
        }
      >
        <InfoList registration={registration} />
      </Card>

      <Availability season={season} registration={registration} />

      <Card title="Account">
        <p className="text-sm text-muted">Signed in as</p>
        <p className="mt-0.5 break-all text-ink">{email || registration.email}</p>
        <Button variant="outline" onClick={signOut} className="mt-4 w-full sm:w-auto">
          Sign out
        </Button>
        <div className="mt-6 border-t border-line pt-5">
          <Withdraw onDone={onWithdrawn} />
          <p className="mt-3 text-xs text-muted">
            Everything is deleted after rush anyway. See{" "}
            <Link href="/privacy" className="underline underline-offset-2">
              privacy
            </Link>
            .
          </p>
        </div>
      </Card>
    </div>
  );
}
