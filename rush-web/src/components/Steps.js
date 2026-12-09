const STEPS = ["Your info", "Photo", "Interview times"];

export default function Steps({ current }) {
  return (
    <nav aria-label="Registration progress" className="mb-8">
      <ol className="flex gap-2">
        {STEPS.map((label, index) => {
          const state = index < current ? "done" : index === current ? "current" : "todo";
          return (
            <li key={label} className="flex-1" aria-current={state === "current" ? "step" : undefined}>
              <div className={`h-1.5 rounded-full ${state === "todo" ? "bg-line" : state === "current" ? "bg-gold" : "bg-navy"}`} />
              <p className={`mt-2 text-xs uppercase tracking-[0.14em] ${state === "todo" ? "text-muted" : "text-navy"}`}>
                <span className="sr-only">{state === "done" ? "Completed: " : state === "current" ? "Current: " : "Next: "}</span>
                {index + 1}. {label}
              </p>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
