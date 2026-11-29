import "server-only";
import { SOLANA_CLUSTER } from "./config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** The organization's active Devnet signing wallet (RLS: members only), or null. */
export async function getBoundWallet(organizationId: string): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("organization_wallets")
    .select("wallet_address")
    .eq("organization_id", organizationId)
    .eq("cluster", SOLANA_CLUSTER)
    .eq("authority_status", "active")
    .maybeSingle();
  return data?.wallet_address ?? null;
}
