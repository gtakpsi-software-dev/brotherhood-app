"use client";

import { useState } from "react";
import Button from "@/components/ui/Button";
import { sectionTitle } from "./seasonText";

export default function Fold({ title, summary, help, action = "Edit", done = "Done", startOpen = false, disabled = false, children }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <section className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className={sectionTitle}>{title}</h3>
          <p className={`mt-1 ${open ? "text-xs text-muted" : "break-words text-sm text-ink-soft"}`}>{open ? help : summary}</p>
        </div>
        <Button size="sm" variant={open ? "ghost" : "outline"} className="shrink-0" aria-expanded={open} aria-label={`${open ? done : action} ${title.toLowerCase()}`} onClick={() => setOpen((on) => !on)} disabled={disabled}>
          {open ? done : action}
        </Button>
      </div>
      {open && children}
    </section>
  );
}
