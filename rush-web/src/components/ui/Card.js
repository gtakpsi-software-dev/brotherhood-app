export default function Card({ title, action, children, className = "" }) {
  return (
    <section className={`rounded-[30px] border border-line bg-paper p-5 sm:p-7 ${className}`} aria-label={typeof title === "string" ? title : undefined}>
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="font-display text-sm uppercase tracking-[0.16em] text-navy">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
