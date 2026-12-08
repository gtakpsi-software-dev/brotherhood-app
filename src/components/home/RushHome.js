import Button from "@/components/ui/Button";
import { formatInZone, formatTime } from "@/lib/zonedTime";
import DashCard from "./DashCard";

const night = (season, id) => season.nights.find((n) => n.id === id) || null;

const dayOf = (iso, zone) => formatInZone(iso, zone, { weekday: "long", month: "short", day: "numeric" });

function nightLine(live) {
  const { season } = live;
  const zone = season.timezone;
  const tonight = night(season, live.tonightId);
  if (tonight) return `${tonight.name} tonight · ${formatTime(tonight.startsAt, zone)}${tonight.location ? ` · ${tonight.location}` : ""}`;
  const now = new Date(live.now).getTime();
  const next = season.nights.filter((n) => new Date(n.startsAt).getTime() > now).sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))[0];
  if (next) return `Next: ${next.name} · ${dayOf(next.startsAt, zone)} at ${formatTime(next.startsAt, zone)}`;
  return "All rush nights are done.";
}

function links(live) {
  const can = (p) => live.permissions.includes(p);
  const commenting = can("rush.comment") && live.commentNightId;
  const upcoming = live.myPis?.upcoming || 0;
  return [
    live.voteLive && { href: "/rush/vote", label: "Vote", variant: "gold" },
    commenting && { href: "/rush", label: "Comment on rushees" },
    can("rush.checkin") && live.checkinNightId && { href: "/rush/checkin", label: "Check-in" },
    live.myPis?.assigned > 0 && { href: "/rush/pis", label: upcoming ? `My PIS interviews · ${upcoming}` : "My PIS interviews" },
    can("rush.bidcom") && { href: "/rush/bidcom", label: "Bid committee" },
  ].filter(Boolean);
}

export default function RushHome({ live }) {
  const commentNight = night(live.season, live.commentNightId);
  const shown = links(live);
  return (
    <DashCard title={`Rush · ${live.season.name}`} action={{ href: "/rush", label: "Open rush" }}>
      <p className="text-sm text-ink">{nightLine(live)}</p>
      {commentNight && (
        <p className="mt-1 text-sm text-muted">Comments for {commentNight.name} close at {formatTime(commentNight.commentClosesAt, live.season.timezone)}.</p>
      )}
      {live.voteLive && <p className="mt-1 text-sm text-muted">The bid vote is running now.</p>}
      {shown.length > 0 && (
        <div className="mt-5 flex flex-wrap gap-3">
          {shown.map((l, i) => (
            <Button key={l.href} href={l.href} size="sm" variant={l.variant || (i === 0 ? "primary" : "outline")}>{l.label}</Button>
          ))}
        </div>
      )}
    </DashCard>
  );
}
