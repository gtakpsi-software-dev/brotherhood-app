const TOKEN = /\[([^\]\n]{1,80})\]\((https:\/\/[^\s)]+)\)|(https:\/\/[^\s<>"')]+)/g;

const linkClass = "break-words text-navy underline underline-offset-4 hover:text-navy-deep";

const render = (line) => {
  const out = [];
  let last = 0;
  for (const match of line.matchAll(TOKEN)) {
    if (match.index > last) out.push(line.slice(last, match.index));
    const href = match[2] || match[3];
    out.push(
      <a key={match.index} href={href} target="_blank" rel="noopener noreferrer" className={linkClass}>
        {match[1] || href}
      </a>
    );
    last = match.index + match[0].length;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
};

export default function Brief({ text, className = "" }) {
  if (!text?.trim()) return null;
  return (
    <div className={`space-y-2 text-[0.95rem] leading-relaxed text-ink-soft ${className}`}>
      {text.split(/\n{2,}/).map((block, i) => (
        <p key={i} className="whitespace-pre-line">
          {render(block)}
        </p>
      ))}
    </div>
  );
}
