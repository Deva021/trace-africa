import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";

export default function PublicNotFound() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
      <EmptyState
        badge="404 · Not published"
        title="Public product passport not found"
        description="This batch passport has not been published or committed on-chain. TraceAfrica never renders invented provenance records for unpublished batches."
        action={
          <Link href="/">
            <Button variant="primary" size="sm">
              Back to TraceAfrica
            </Button>
          </Link>
        }
      />
    </div>
  );
}
