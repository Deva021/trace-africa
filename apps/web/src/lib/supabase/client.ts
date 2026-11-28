import { createBrowserClient } from "@supabase/ssr";
import { getSupabasePublicEnv } from "@/lib/config/supabase-env";
import type { Database } from "./database.types";

/**
 * Supabase client for Client Components. Uses only the publishable key, so every
 * query is subject to Row Level Security as the signed-in user (or anon).
 * Never use the result of client-side auth calls to make authorization decisions;
 * verify identity on the server with getAuthenticatedUser().
 */
export function createSupabaseBrowserClient() {
  const { url, publishableKey } = getSupabasePublicEnv();
  return createBrowserClient<Database>(url, publishableKey);
}
