import "server-only";
import { listTransfers } from "@/features/custody/server/custody";
import { listSales } from "@/features/sales/server/sales";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hasOrganizationPermission } from "../permissions";
import { buildWorkspaceGuide } from "../workspace-guide";
import { getOrganizationWalletAndSync, type OrganizationRole } from "./memberships";

/** Loads the facts for the "Next steps" panel (all reads are RLS-scoped to the member). */
export async function loadWorkspaceGuide(orgId: string, role: OrganizationRole, verified: boolean) {
  const supabase = await createSupabaseServerClient();
  const [{ activeWallet, syncRow }, lots, published, sales, transfers] = await Promise.all([
    getOrganizationWalletAndSync(orgId),
    supabase.from("batches").select("id", { count: "exact", head: true }).eq("organization_id", orgId),
    supabase
      .from("batches")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", orgId)
      .neq("lifecycle_status", "draft"),
    listSales(orgId),
    listTransfers(orgId),
  ]);

  const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? v[0] ?? null : v ?? null);
  return buildWorkspaceGuide({
    orgId,
    isOwner: hasOrganizationPermission(role, "organization.editIdentity"),
    canEdit: hasOrganizationPermission(role, "traceability.draft.edit"),
    walletBound: Boolean(activeWallet),
    registeredOnChain: Boolean(syncRow?.onchain_is_active),
    verified,
    lotCount: lots.count ?? 0,
    publishedLotCount: published.count ?? 0,
    tradedOrTransferred:
      sales.some((s) => s.status !== "prepared" && s.status !== "cancelled") || transfers.some((t) => t.status === "accepted"),
    sales: sales
      .filter((s) => !["prepared", "cancelled", "completed"].includes(s.status))
      .map((s) => {
        const isSeller = s.seller_organization_id === orgId;
        const transferRows = (s as unknown as { transfers?: { status: string }[] | null }).transfers ?? [];
        return {
          id: s.id,
          role: isSeller ? ("seller" as const) : ("buyer" as const),
          status: s.status,
          method: s.payment_method,
          counterparty: (isSeller ? one(s.buyer)?.name : one(s.seller)?.name) ?? "your partner",
          lotName: one(s.batch)?.name ?? "the lot",
          shipped: transferRows.some((t) => t.status === "pending"),
          bankSubmitted: Boolean(one(s.bank)),
        };
      }),
    incomingTransfers: transfers
      .filter((t) => t.status === "pending" && t.to_organization_id === orgId)
      .map((t) => ({
        id: t.id,
        from: one(t.from_org)?.name ?? "a partner",
        lotName: one(t.batch)?.name ?? "a lot",
        saleLinked: Boolean(t.sale_id),
      })),
  });
}
