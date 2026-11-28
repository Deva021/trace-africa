"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/states";

export default function OrganizationError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorState
      title="Organization workspace error"
      message={
        error.message ||
        "We could not load this organization workspace safely."
      }
      code={error.digest}
      onRetry={reset}
      action={
        <Link href="/">
          <Button variant="secondary" size="sm">
            Return Home
          </Button>
        </Link>
      }
    />
  );
}
