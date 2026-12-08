export const card = "rounded-[30px] border border-line bg-paper p-5 sm:p-6";
export const sectionTitle = "font-display text-sm uppercase tracking-[0.18em] text-ink";
export const keyText = "font-mono text-[11px] text-muted";

export const nameOf = (person) => `${person.firstName} ${person.lastName}`;

export const byArea = (registry, keep = () => true) =>
  registry.areas
    .map((area) => ({ ...area, permissions: registry.permissions.filter((p) => p.area === area.key && keep(p)) }))
    .filter((area) => area.permissions.length);

export const sourceText = (source) => {
  if (source.type !== "group") return source.name;
  return source.via === "member" ? `${source.name} group` : `${source.name} group, ${source.via}`;
};

export const whenText = (iso) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

export const splitList = (text) => text.split(",").map((s) => s.trim()).filter(Boolean);
