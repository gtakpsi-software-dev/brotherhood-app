import { chipClass } from "./programText";

export default function StatusChip({ map, status, children }) {
  const entry = map[status] || { label: status, tone: "neutral" };
  return <span className={chipClass(entry.tone)}>{children || entry.label}</span>;
}
