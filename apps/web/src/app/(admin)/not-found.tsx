import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";

export default function AdminNotFound() {
  return (
    <EmptyState
      badge="404 · Restricted"
      title="Platform administration unavailable"
      description="This administration resource does not exist, or your signed-in account does not hold platform administrator privileges."
      action={
        <Link href="/" className={buttonVariants({ variant: "secondary", size: "sm" })}>
          Return to Public Site
        </Link>
      }
    />
  );
}
