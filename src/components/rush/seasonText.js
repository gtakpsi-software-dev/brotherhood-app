export const STATUS_LABEL = { draft: "Draft", live: "Live", closed: "Closed" };

export const TIMEZONES = ["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "Pacific/Honolulu"];

export const linesToList = (value) => [...new Set(value.split("\n").map((line) => line.trim()).filter(Boolean))];

export const listToLines = (list) => (list || []).join("\n");

export const sectionTitle = "font-display text-sm uppercase tracking-[0.18em] text-ink";

export const card = "rounded-[30px] border border-line bg-paper p-5 sm:p-6";

export const keyFor = (label, taken) => {
  const words = label.replace(/[^A-Za-z0-9 ]/g, " ").trim().split(/\s+/).filter(Boolean);
  const base = words.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join("").replace(/^[^A-Za-z]+/, "") || "category";
  let key = base.slice(0, 28);
  for (let n = 2; taken.has(key); n += 1) key = `${base.slice(0, 28)}${n}`;
  return key;
};

export const upperKey = (label, taken) => {
  const base = label.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^[^A-Z]+|_+$/g, "").slice(0, 28) || "COLUMN";
  let key = base;
  for (let n = 2; taken.has(key); n += 1) key = `${base}_${n}`;
  return key;
};
