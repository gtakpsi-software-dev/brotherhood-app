import { PIS_STATUS, slotWhen } from "./pisText";

const panel = "rounded-[28px] border border-line bg-paper p-4 sm:p-5";
const heading = "font-display text-sm uppercase tracking-[0.18em] text-ink";

export default function PisReview({ pis, season }) {
  if (!pis) {
    return (
      <section className={`${panel} space-y-1`}>
        <h2 className={heading}>PIS</h2>
        <p className="text-sm text-muted">Not scheduled.</p>
      </section>
    );
  }
  const status = PIS_STATUS[pis.status] || PIS_STATUS.scheduled;
  return (
    <section className={`${panel} space-y-4`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className={heading}>PIS</h2>
        <span className={`rounded-full border px-2.5 py-0.5 text-xs ${status.className}`}>{status.label}</span>
      </div>
      <p className="-mt-2 text-xs text-muted">
        {slotWhen(pis, season.timezone)} · {pis.interviewers.map((i) => i.name).join(", ") || "no interviewers"}
      </p>
      <dl className="space-y-3">
        {pis.questions.map((q) => (
          <div key={q.key}>
            <dt className="text-sm font-semibold leading-snug text-ink">
              {q.bucket && <span className="mb-0.5 block text-[0.7rem] font-normal uppercase tracking-[0.14em] text-gold-deep">{q.bucket}</span>}
              {q.text}
            </dt>
            <dd className={`mt-0.5 whitespace-pre-line break-words text-[0.95rem] leading-relaxed ${q.value ? "text-ink-soft" : "text-muted"}`}>{q.value || "No notes."}</dd>
          </div>
        ))}
      </dl>
      <div className="space-y-2">
        <h3 className="font-display text-xs uppercase tracking-[0.16em] text-muted">Verdicts</h3>
        {pis.verdicts.length ? (
          <ul className="space-y-2">
            {pis.verdicts.map((v) => (
              <li key={v.by.id} className="rounded-2xl border border-line bg-mist/50 p-3">
                <p className="text-sm font-semibold text-ink">{v.by.name}</p>
                {pis.verdictQuestions.map((q) => (
                  <p key={q.id} className="text-sm text-ink-soft">
                    <span className="text-muted">{q.text} </span>
                    {v.answers[q.id] || "—"}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">No verdicts yet.</p>
        )}
      </div>
    </section>
  );
}
