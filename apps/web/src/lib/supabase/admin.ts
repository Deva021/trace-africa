import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabasePublicEnv } from "@/lib/config/supabase-env";
import type { Database } from "./database.types";

/**
 * Privileged Supabase client (secret key, bypasses RLS). `server-only` makes any
 * import from a Client Component a build error, so the key can never reach a browser.
 *
 * Use it ONLY for the RPCs that are deliberately not callable by users, after the
 * calling Server Action has authenticated and authorized the user itself:
 *   - bind_organization_wallet         (server has verified the Ed25519 signature)
 *   - record_organization_onchain_state (server has read the account from Solana)
 * Everything else must use createSupabaseServerClient() so RLS applies.
 */
export function createSupabaseAdminClient() {
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey || !secretKey.trim()) {
    throw new Error("SUPABASE_SECRET_KEY is not set. Add it to apps/web/.env.local (server-only, never NEXT_PUBLIC_).");
  }
  const { url } = getSupabasePublicEnv();
  return createClient<Database>(url, secretKey.trim(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
