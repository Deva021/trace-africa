"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/states";

export default function PublicError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <ErrorState
        title="Unable to render public page"
        message={
          error.message ||
          "An unexpected rendering error occurred while loading this public view."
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
    </div>
  );
}
