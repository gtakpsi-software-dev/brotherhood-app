import Button from "@/components/ui/Button";
import Page from "@/components/ui/Page";

export default function NotFound() {
  return (
    <Page title="Page not found" description="That page doesn't exist.">
      <Button href="/" variant="outline" className="w-full sm:w-auto">
        Back to rush home
      </Button>
    </Page>
  );
}
