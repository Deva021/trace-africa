import { redirect } from "next/navigation";
import { cache } from "react";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type AuthenticatedUser = {
  id: string;
  email: string | null;
};

/**
 * Returns the verified signed-in user, or null. Uses auth.getClaims(), which
 * validates the access token's signature and expiry (asymmetric keys locally, or
 * with the Auth server otherwise). Never trust a user id sent by the client and
 * never use getSession() for authorization on the server.
 * Cached per request, so pages and helpers can call it freely.
 */
export const getAuthenticatedUser = cache(async (): Promise<AuthenticatedUser | null> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data) {
    return null;
  }
  const { sub, email, is_anonymous: isAnonymous } = data.claims;
  if (typeof sub !== "string" || sub.length === 0 || isAnonymous === true) {
    return null;
  }
  return { id: sub, email: typeof email === "string" ? email : null };
});

/** Redirects to /login (returning to `returnTo` afterwards) when nobody is signed in. */
export async function requireUser(returnTo: string): Promise<AuthenticatedUser> {
  const user = await getAuthenticatedUser();
  if (!user) {
    redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  }
  return user;
}
