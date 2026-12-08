import Button from "./Button";
import Notice from "./Notice";

export default function ErrorState({ error, onRetry }) {
  return (
    <div className="space-y-4">
      <Notice tone="error">{error?.message || "Something went wrong."}</Notice>
      {onRetry && (
        <Button variant="outline" onClick={onRetry} className="w-full sm:w-auto">
          Try again
        </Button>
      )}
    </div>
  );
}
