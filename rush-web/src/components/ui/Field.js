const control =
  "block w-full appearance-none rounded-2xl border border-line bg-paper text-base text-ink transition-colors placeholder:text-muted/70 hover:border-muted/50 focus:border-navy focus:outline-none focus:ring-2 focus:ring-gold-bright/30 disabled:cursor-not-allowed disabled:bg-mist disabled:opacity-70 aria-[invalid=true]:border-danger [&[readonly]]:bg-mist [&[readonly]]:text-ink-soft";

export const inputClass = `${control} h-12 px-4`;

export function Label({ htmlFor, children, hint }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline justify-between gap-3 text-sm text-ink-soft">
      <span className="min-w-0">{children}</span>
      {hint && <span className="shrink-0 text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function FieldError({ id, children }) {
  if (!children) return null;
  return (
    <p id={id} className="mt-1.5 text-sm text-danger">
      {children}
    </p>
  );
}

export function Input({ className = "", ...props }) {
  return <input className={`${inputClass} ${className}`} {...props} />;
}

export function Select({ className = "", children, ...props }) {
  return (
    <div className={`relative ${className}`}>
      <select className={`${inputClass} truncate pr-11`} {...props}>
        {children}
      </select>
      <svg aria-hidden viewBox="0 0 20 20" fill="currentColor" className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted">
        <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.17l3.71-3.94a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z" clipRule="evenodd" />
      </svg>
    </div>
  );
}
