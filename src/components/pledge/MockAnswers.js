const show = (item) => {
  if (item.value === null || item.value === undefined || item.value === "") return "—";
  if (item.type === "rating") return `${item.value} / 5`;
  if (item.type === "yesno") return item.value ? "Yes" : "No";
  return item.value;
};

export default function MockAnswers({ items }) {
  const short = items.filter((i) => i.type !== "text");
  const long = items.filter((i) => i.type === "text" && i.value);
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {short.map((item) => (
          <div key={item.key} className="rounded-2xl bg-mist px-3 py-2">
            <dt className="text-xs text-muted">{item.label}</dt>
            <dd className="mt-0.5 font-display text-base text-ink">{show(item)}</dd>
          </div>
        ))}
      </dl>
      {long.map((item) => (
        <div key={item.key}>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-soft">{item.label}</p>
          <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink">{item.value}</p>
        </div>
      ))}
    </div>
  );
}
