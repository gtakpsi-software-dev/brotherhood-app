import { DocumentArrowDownIcon } from "@heroicons/react/24/outline";
import { apiUrl } from "@/lib/api";

const size = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

export default function FileLink({ file }) {
  if (!file?.url) return null;
  return (
    <a href={apiUrl(file.url)} className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-2xl border border-line bg-mist px-3 py-2 text-sm text-ink hover:border-navy">
      <DocumentArrowDownIcon className="h-5 w-5 shrink-0 text-navy" aria-hidden />
      <span className="min-w-0 truncate">{file.filename}</span>
      <span className="shrink-0 text-xs text-muted">{size(file.size)}</span>
    </a>
  );
}
