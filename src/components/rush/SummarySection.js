"use client";

import { rushAPI } from "@/lib/api";
import { blindWords, quoted } from "@/lib/blindWords";
import SharedText from "./SharedText";

export default function SummarySection({ code, section, now, onReview, blind = false }) {
  const caught = blind ? blindWords(section.value) : [];
  return (
    <div>
      <SharedText
        id={`summary-${section.key}`}
        label={section.label}
        section={section}
        now={now}
        onDoc={onReview}
        rows={1}
        placeholder="Tap to write"
        autoGrow
        pick={(review) => review.sections?.find((s) => s.key === section.key)}
        api={{
          take: () => rushAPI.takeLease(code, section.key),
          drop: () => rushAPI.dropLease(code, section.key),
          save: (body) => rushAPI.saveSection(code, section.key, body),
        }}
      />
      {caught.length > 0 && <p className="mt-1.5 text-xs text-gold-deep">This is a blind note. Change {quoted(caught)} to &ldquo;they&rdquo;.</p>}
    </div>
  );
}
