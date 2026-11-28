import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { safeRedirectPath } from "@/features/auth/redirect";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const CONFIRMABLE_TYPES = new Set<EmailOtpType>(["signup", "email"]);

/**
 * Email-confirmation landing route. Supports both link styles Supabase can send:
 *  - token_hash + type (custom email template using {{ .TokenHash }})
 *  - code (default template, PKCE flow started by registerAction in this browser)
 * On success the session cookies are set and the user is sent to a safe local path.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const next = safeRedirectPath(searchParams.get("next"));
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");

  const supabase = await createSupabaseServerClient();
  let confirmed = false;

  if (tokenHash && type && CONFIRMABLE_TYPES.has(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    confirmed = !error;
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    confirmed = !error;
  }

  const destination = confirmed ? next : "/login?error=confirmation";
  return NextResponse.redirect(new URL(destination, request.nextUrl.origin));
}
