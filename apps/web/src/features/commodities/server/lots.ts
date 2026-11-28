import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Read operations for source lots. All of them use the signed-in user's
// publishable-key client, so Row Level Security decides what is visible: members
// of the owning organization only. Callers must still gate the route with
// requireOrganizationPermission(orgId, "organization.read", …).

const LOT_LIST_COLUMNS =
  "id, reference, name, commodity_code, origin_country_code, origin_region, quantity_text:quantity::text, quantity_unit, lifecycle_status, created_at" as const;

const LOT_DETAIL_COLUMNS =
  "id, organization_id, batch_kind, commodity_code, reference, name, origin_country_code, origin_region, origin_locality, quantity_text:quantity::text, quantity_unit, production_period_start, production_period_end, details, details_schema_version, notes, lifecycle_status, created_by, created_at, updated_at" as const;

/** The commodity catalog (read-only for clients). */
export const listCommodities = cache(async () => {
  const supabase = await createSupabaseServerClient();
  return supabase
    .from("commodities")
    .select("code, commodity_class, label, description, allowed_units, lot_creation_enabled, details_schema_version")
    .order("sort_order");
});

export async function listSourceLots(organizationId: string) {
  const supabase = await createSupabaseServerClient();
  return supabase
    .from("batches")
    .select(LOT_LIST_COLUMNS)
    .eq("organization_id", organizationId)
    .eq("batch_kind", "source")
    .order("created_at", { ascending: false })
    .limit(200);
}

/**
 * One lot with its declared sources and evidence metadata. Filtering by both the
 * lot id and the organization id means a lot id from another organization reads
 * as "not found" exactly like a missing one.
 */
export const getSourceLot = cache(async (organizationId: string, batchId: string) => {
  const supabase = await createSupabaseServerClient();
  const lot = await supabase
    .from("batches")
    .select(LOT_DETAIL_COLUMNS)
    .eq("id", batchId)
    .eq("organization_id", organizationId)
    .eq("batch_kind", "source")
    .maybeSingle();
  if (lot.error) {
    throw new Error("Could not load the lot.");
  }
  if (!lot.data) {
    return null;
  }
  const [sources, evidence] = await Promise.all([
    supabase
      .from("batch_source_declarations")
      .select("id, source_type, name, country_code, region, locality, external_reference, notes, created_at")
      .eq("batch_id", batchId)
      .eq("organization_id", organizationId)
      .order("created_at"),
    supabase
      .from("evidence_documents")
      .select("id, document_type, original_filename, mime_type, size_bytes, description, source_declaration_id, created_at")
      .eq("batch_id", batchId)
      .eq("organization_id", organizationId)
      .order("created_at"),
  ]);
  if (sources.error || evidence.error) {
    throw new Error("Could not load the lot.");
  }
  return { lot: lot.data, sources: sources.data, evidence: evidence.data };
});

export type SourceLotDetail = NonNullable<Awaited<ReturnType<typeof getSourceLot>>>;
