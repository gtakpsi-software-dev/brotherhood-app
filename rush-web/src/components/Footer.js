import Link from "next/link";

export default function Footer() {
  return (
    <footer className="bg-charcoal pb-safe text-paper/80">
      <div className="mx-auto flex max-w-3xl flex-col gap-3 px-safe py-8 text-sm sm:flex-row sm:items-center sm:justify-between">
        <p>
          <span className="font-display tracking-[0.1em] text-paper">ΑΚΨ</span> Epsilon Sigma Chapter, Georgia Tech
        </p>
        <Link href="/privacy" className="-my-3 flex min-h-11 w-fit items-center text-xs uppercase tracking-[0.15em] hover:text-gold-light">
          Privacy
        </Link>
      </div>
    </footer>
  );
}
