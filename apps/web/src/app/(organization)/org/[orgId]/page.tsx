import { notFound } from "next/navigation";
export default async function OrganizationHome({ params }: { params: Promise<{ orgId: string }> }) {
  await params;
  // Authentication and tenant RLS are implemented in Tasks 1.3-1.4.
  notFound();
}
