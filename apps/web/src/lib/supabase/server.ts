import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabasePublicEnv } from "@/lib/config/supabase-env";
import type { Database } from "./database.types";

/**
 * Request-scoped Supabase client for Server Components, Server Actions and Route
 * Handlers. Create a new client per request; never share one across requests.
 * It uses the publishable key with the user's session cookies, so Row Level
 * Security applies exactly as it would for that user.
 */
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  const { url, publishableKey } = getSupabasePublicEnv();

  return createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot write cookies. Session refresh is handled by
          // src/proxy.ts, and Server Actions/Route Handlers can write normally.
        }
      },
    },
  });
}
