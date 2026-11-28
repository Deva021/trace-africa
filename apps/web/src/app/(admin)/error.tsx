"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/states";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorState
      title="Platform administration error"
      message={
        error.message ||
        "Unable to load privileged administration view."
      }
      code={error.digest}
      onRetry={reset}
      action={
        <Link href="/">
          <Button variant="secondary" size="sm">
            Exit Admin
          </Button>
        </Link>
      }
    />
  );
}
