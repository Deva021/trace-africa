import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";

export default function AdminNotFound() {
  return (
    <EmptyState
      badge="Privileged Surface Locked · Task 1.5"
      title="Platform administration is disabled before auth & RLS"
      description="Admin organization verification and bank-review queues remain inaccessible until server-verified platform administrator roles and audit logging are implemented."
      action={
        <Link href="/">
          <Button variant="secondary" size="sm">
            Return to Public Site
          </Button>
        </Link>
      }
    />
  );
}
