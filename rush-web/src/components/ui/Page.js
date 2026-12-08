export default function Page({ eyebrow, title, description, tabs, children, wide = false }) {
  return (
    <>
      <section className="bg-navy text-paper">
        <div className={`mx-auto px-safe py-10 sm:py-14 ${wide ? "max-w-3xl" : "max-w-xl"}`}>
          {eyebrow && <p className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-gold-light">{eyebrow}</p>}
          <h1 className="font-display text-2xl uppercase leading-tight tracking-[0.08em] sm:text-4xl">{title}</h1>
          {description && <p className="mt-3 text-paper/85 sm:text-lg">{description}</p>}
          {tabs}
        </div>
      </section>
      <div className={`mx-auto w-full flex-1 px-safe py-8 sm:py-12 ${wide ? "max-w-3xl" : "max-w-xl"}`}>{children}</div>
    </>
  );
}
