import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { LOT_EVIDENCE_BUCKET } from "@/features/commodities/evidence";
import { authorizeOrganizationAction } from "@/features/organizations/server/memberships";

const SIGNED_URL_SECONDS = 60;

function notFound() {
  return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
}

/**
 * Private evidence download. Authorizes the signed-in user as a member of the
 * organization (any role), checks the evidence row belongs to that organization
 * and lot (through RLS), then redirects to a 60-second signed URL created with the
 * user's own client, which Storage RLS checks again. The bucket has no public URLs.
 * Every failure is the same 404, so other tenants' ids cannot be probed.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ orgId: string; batchId: string; evidenceId: string }> },
) {
  const { orgId, batchId, evidenceId } = await params;
  if (!z.uuid().safeParse(batchId).success || !z.uuid().safeParse(evidenceId).success) {
    return notFound();
  }
  const auth = await authorizeOrganizationAction(orgId, "organization.read");
  if (!auth.ok) {
    return notFound();
  }

  const { data: evidence } = await auth.supabase
    .from("evidence_documents")
    .select("storage_path, original_filename")
    .eq("id", evidenceId)
    .eq("batch_id", batchId)
    .eq("organization_id", auth.organizationId)
    .maybeSingle();
  if (!evidence) {
    return notFound();
  }

  const { data: signed, error } = await auth.supabase.storage
    .from(LOT_EVIDENCE_BUCKET)
    .createSignedUrl(evidence.storage_path, SIGNED_URL_SECONDS, { download: evidence.original_filename });
  if (error || !signed?.signedUrl) {
    return notFound();
  }

  return NextResponse.redirect(signed.signedUrl, {
    status: 303,
    headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}
