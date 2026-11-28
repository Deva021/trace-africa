import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";

export default function OrganizationNotFound() {
  return (
    <EmptyState
      badge="Protected Tenant Surface · Tasks 1.3–1.4"
      title="Organization workspace is not accessible yet"
      description="Tenant workspaces remain closed until Supabase authentication, organization memberships, and Row Level Security checks are wired."
      action={
        <Link href="/">
          <Button variant="primary" size="sm">
            Back to Public Home
          </Button>
        </Link>
      }
    />
  );
}
