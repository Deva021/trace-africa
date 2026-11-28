import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";

/**
 * Shown for unknown organizations and for organizations the user is not an
 * active member of (including suspended/removed memberships). The wording is the
 * same in every case so it does not reveal whether an organization exists.
 */
export default function OrganizationNotFound() {
  return (
    <EmptyState
      title="Organization workspace not available"
      description="This organization does not exist, or your account does not have access to this page. If you were removed or suspended, ask an Owner for a new invitation."
      action={
        <Link href="/account" className={buttonVariants({ size: "sm" })}>
          Go to your organizations
        </Link>
      }
    />
  );
}
