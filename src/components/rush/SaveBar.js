import Button from "@/components/ui/Button";
import Notice from "@/components/ui/Notice";

export default function SaveBar({ label, busy, dirty, error }) {
  const stuck = dirty || busy || error;
  return (
    <div className={stuck ? "sticky bottom-[calc(var(--tabbar-h)+env(safe-area-inset-bottom)+0.5rem)] z-20 space-y-3 rounded-[22px] border border-line bg-paper/95 p-3 shadow-[0_8px_30px_rgba(0,48,87,0.14)] backdrop-blur sm:bottom-4" : ""}>
      <Notice tone="error">{error}</Notice>
      <div className="flex flex-wrap items-center justify-end gap-3">
        {dirty && !busy && <p className="mr-auto pl-1 text-sm text-ink-soft">Not saved yet</p>}
        <Button type="submit" disabled={busy || !dirty}>{busy ? "Saving..." : label}</Button>
      </div>
    </div>
  );
}
