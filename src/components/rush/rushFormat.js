import { formatTime, formatWhen } from "@/lib/zonedTime";

export const nightName = (season, nightId) => season.nights.find((n) => n.id === nightId)?.name || "Earlier night";

export const timeIn = (season, iso) => formatTime(iso, season.timezone);

export const whenIn = (season, iso) => formatWhen(iso, season.timezone);

export const fullName = (rushee) => `${rushee.firstName} ${rushee.lastName}`.trim();

export const byNight = (season, items) => {
  const order = new Map(season.nights.map((n, index) => [n.id, index]));
  const groups = new Map();
  items.forEach((item) => groups.set(item.nightId, [...(groups.get(item.nightId) || []), item]));
  return [...groups.entries()]
    .sort(([a], [b]) => (order.get(b) ?? -1) - (order.get(a) ?? -1))
    .map(([nightId, list]) => ({ nightId, name: nightName(season, nightId), items: list }));
};

const words = (text) => text.toLowerCase().split(/\s+/).filter(Boolean);

export const matchesName = (rushee, query) => {
  const terms = words(query);
  if (!terms.length) return true;
  const names = words(fullName(rushee));
  return terms.every((term) => names.some((name) => name.startsWith(term)) || String(rushee.rushNumber) === term.replace(/^#/, ""));
};
