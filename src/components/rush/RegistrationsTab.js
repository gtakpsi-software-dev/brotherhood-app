"use client";

import { useEffect, useMemo, useState } from "react";
import { rushAPI } from "@/lib/api";
import { errorMessage } from "@/lib/feedbackFormat";
import { formatInZone, formatWhen } from "@/lib/zonedTime";
import { Input } from "@/components/ui/Field";
import Notice from "@/components/ui/Notice";
import Spinner from "@/components/ui/Spinner";
import RushPhoto from "./RushPhoto";
import { card } from "./seasonText";

const SEARCHED = ["firstName", "lastName", "email", "phone", "housing", "major", "classYear", "exposure"];

const phoneText = (digits) => (/^\d{10}$/.test(digits) ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : digits);

const pisText = (r, tz) => (r.pisStartsAt ? `${formatWhen(r.pisStartsAt, tz)}${r.flexWindow ? " · flexible" : ""}` : "Not booked");

const registeredText = (r, tz) => formatInZone(r.createdAt, tz, { month: "short", day: "numeric" });

function RegistrationCard({ r, tz }) {
  return (
    <li className="flex gap-3 px-4 py-4">
      <RushPhoto registration={r} className="h-14 w-14 text-base" />
      <div className="min-w-0 flex-1 space-y-0.5 text-sm">
        <p className="text-ink">
          {r.firstName} {r.lastName}
          {r.pronouns && <span className="ml-1.5 text-xs text-muted">{r.pronouns}</span>}
        </p>
        <p className="text-ink-soft">{[r.major, r.classYear].filter(Boolean).join(" · ")}</p>
        <p className="truncate text-muted">{r.email}</p>
        <p className="text-muted">{phoneText(r.phone)}{r.housing && ` · ${r.housing}`}</p>
        <p className="text-muted">PIS: {pisText(r, tz)}</p>
        <p className="text-xs text-muted">{r.exposure} · registered {registeredText(r, tz)}</p>
      </div>
    </li>
  );
}

function RegistrationTable({ rows, tz }) {
  const th = "px-3 py-3 text-left font-normal";
  return (
    <div className="hidden overflow-x-auto rounded-[30px] border border-line bg-paper md:block">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-line bg-mist text-xs uppercase tracking-[0.12em] text-muted">
            <th scope="col" className={`${th} pl-5`}>Rushee</th>
            <th scope="col" className={th}>Contact</th>
            <th scope="col" className={th}>Housing</th>
            <th scope="col" className={th}>Major</th>
            <th scope="col" className={th}>Year</th>
            <th scope="col" className={th}>Heard from</th>
            <th scope="col" className={th}>PIS</th>
            <th scope="col" className={`${th} pr-5`}>Registered</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.id} className="align-top">
              <th scope="row" className="py-3 pl-5 pr-3 text-left font-normal">
                <div className="flex items-center gap-3">
                  <RushPhoto registration={r} />
                  <div className="min-w-0">
                    <p className="text-ink">{r.firstName} {r.lastName}</p>
                    {r.pronouns && <p className="text-xs text-muted">{r.pronouns}</p>}
                  </div>
                </div>
              </th>
              <td className="px-3 py-3">
                <p className="text-ink-soft">{r.email}</p>
                <p className="text-xs text-muted">{phoneText(r.phone)}</p>
              </td>
              <td className="px-3 py-3 text-ink-soft">{r.housing}</td>
              <td className="px-3 py-3 text-ink-soft">{r.major}</td>
              <td className="px-3 py-3 text-ink-soft">{r.classYear}</td>
              <td className="px-3 py-3 text-ink-soft">{r.exposure}</td>
              <td className="px-3 py-3 text-ink-soft">{pisText(r, tz)}</td>
              <td className="py-3 pl-3 pr-5 text-muted">{registeredText(r, tz)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function RegistrationsTab({ season }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const tz = season.timezone;

  useEffect(() => {
    let cancelled = false;
    rushAPI
      .registrations(season.id)
      .then(({ data }) => !cancelled && setRows(data.data))
      .catch((err) => !cancelled && setError(errorMessage(err, "Couldn't load registrations.")));
    return () => {
      cancelled = true;
    };
  }, [season.id]);

  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!rows || !words.length) return rows || [];
    return rows.filter((r) => {
      const haystack = SEARCHED.map((key) => r[key]).join(" ").toLowerCase();
      return words.every((word) => haystack.includes(word));
    });
  }, [rows, query]);

  if (error) return <Notice tone="error">{error}</Notice>;
  if (!rows) return <Spinner />;

  const booked = rows.filter((r) => r.pisStartsAt).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-soft">
          <span className="font-display text-lg text-ink">{rows.length}</span> registered · {booked} booked a PIS
        </p>
        <div className="w-full sm:w-72">
          <label htmlFor="reg-search" className="sr-only">Search registrations</label>
          <Input id="reg-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, email, major" />
        </div>
      </div>
      {rows.length === 0 ? (
        <p className={`${card} text-center text-sm text-muted`}>No one has registered yet.</p>
      ) : shown.length === 0 ? (
        <p className={`${card} text-center text-sm text-muted`}>No one matches that search.</p>
      ) : (
        <>
          <ul className="divide-y divide-line overflow-hidden rounded-[30px] border border-line bg-paper md:hidden">
            {shown.map((r) => (
              <RegistrationCard key={r.id} r={r} tz={tz} />
            ))}
          </ul>
          <RegistrationTable rows={shown} tz={tz} />
        </>
      )}
    </div>
  );
}
