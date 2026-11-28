import { notFound } from "next/navigation";
export default async function PassportPage({ params }: { params: Promise<{ batchId: string }> }) {
  await params;
  // Public passports must not render invented or uncommitted provenance data.
  notFound();
}
