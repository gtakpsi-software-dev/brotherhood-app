import Link from "next/link";

const base =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-full text-center font-display uppercase tracking-[0.12em] transition-colors disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-bright";

const variants = {
  primary: "bg-navy text-paper hover:bg-navy-deep active:bg-navy-deep",
  gold: "bg-gold text-navy-deep hover:bg-gold-bright active:bg-gold-bright",
  outline: "border border-navy text-navy hover:bg-navy hover:text-paper",
  light: "border border-paper/80 text-paper hover:bg-paper hover:text-ink",
  ghost: "text-navy hover:bg-navy/5",
  danger: "bg-danger text-paper hover:bg-danger/90",
  "danger-outline": "border border-danger/50 text-danger hover:bg-danger/5",
};

const sizes = {
  sm: "px-5 py-2 text-xs",
  md: "px-6 py-3 text-sm",
  lg: "px-8 py-4 text-base",
};

export function buttonClass({ variant = "primary", size = "md", className = "" } = {}) {
  return `${base} ${variants[variant]} ${sizes[size]} ${className}`;
}

export default function Button({ href, variant, size, className, type = "button", ...props }) {
  const classes = buttonClass({ variant, size, className });
  if (href) return <Link href={href} className={classes} {...props} />;
  return <button type={type} className={classes} {...props} />;
}

const textBase =
  "inline-flex min-h-11 items-center justify-center rounded-full px-3 text-sm font-medium text-navy underline-offset-4 transition-colors hover:underline disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-bright";

export function TextButton({ href, className = "", type = "button", ...props }) {
  const classes = `${textBase} ${className}`;
  if (href) return <Link href={href} className={classes} {...props} />;
  return <button type={type} className={classes} {...props} />;
}
