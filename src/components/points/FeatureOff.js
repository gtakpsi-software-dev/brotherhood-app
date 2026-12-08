import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";

export default function FeatureOff({ what }) {
  return (
    <div className="mx-auto w-full max-w-2xl flex-1 px-5 py-16 sm:px-8">
      <EmptyState title={`${what} are off`} description={`${what} aren't turned on for your account yet.`} action={<Button href="/" variant="outline">Go home</Button>} />
    </div>
  );
}
