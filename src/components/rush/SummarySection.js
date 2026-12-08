"use client";

import { rushAPI } from "@/lib/api";
import SharedText from "./SharedText";

export default function SummarySection({ code, section, now, onReview }) {
  return (
    <SharedText
      id={`summary-${section.key}`}
      label={section.label}
      section={section}
      now={now}
      onDoc={onReview}
      rows={2}
      autoGrow
      pick={(review) => review.sections?.find((s) => s.key === section.key)}
      api={{
        take: () => rushAPI.takeLease(code, section.key),
        drop: () => rushAPI.dropLease(code, section.key),
        save: (body) => rushAPI.saveSection(code, section.key, body),
      }}
    />
  );
}
