import Button from "@/components/ui/Button";
import EmptyState from "@/components/ui/EmptyState";

const COPY = {
  off: { title: "Rush is off", description: "Rush tools aren't turned on for your account yet." },
  admins: { title: "Rush admins only", description: "Ask the rush chair or an admin if you need to set up rush." },
};

export default function RushLocked({ reason, action }) {
  return (
    <div className="mx-auto w-full max-w-2xl flex-1 px-5 py-16 sm:px-8">
      <EmptyState {...COPY[reason]} action={action || <Button href="/brothers" variant="outline">Browse brothers</Button>} />
    </div>
  );
}
