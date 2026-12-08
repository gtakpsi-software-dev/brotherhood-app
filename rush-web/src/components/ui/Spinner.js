export default function Spinner({ label = "Loading", className = "" }) {
  return (
    <div role="status" className={`flex justify-center py-16 ${className}`}>
      <div aria-hidden className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-navy motion-reduce:animate-none" />
      <span className="sr-only">{label}</span>
    </div>
  );
}
