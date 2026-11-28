import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { readSupabasePublicEnv } from "@/lib/config/supabase-env";
import type { Database } from "./database.types";

/**
 * Refreshes the Supabase session cookies on each request so Server Components see
 * a valid access token. This is not an authorization check: protected pages and
 * actions must still verify the user server-side (see features/auth/server/session.ts).
 */
export async function updateSupabaseSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const env = readSupabasePublicEnv();
  if (!env) {
    return response;
  }

  const supabase = createServerClient<Database>(env.url, env.publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        for (const [key, value] of Object.entries(headers ?? {})) {
          response.headers.set(key, value);
        }
      },
    },
  });

  // Validates the JWT (refreshing it when needed). Do not add code between client
  // creation and this call, and always return `response` so refreshed cookies persist.
  await supabase.auth.getClaims();

  return response;
}
