/**
 * Maps Supabase Auth error codes to safe, user-facing messages. Unknown errors get
 * a generic message so internal details are never shown to users.
 * Codes: https://supabase.com/docs/guides/auth/debugging/error-codes
 */
const AUTH_ERROR_MESSAGES: Record<string, string> = {
  invalid_credentials: "Incorrect email or password.",
  email_not_confirmed: "Confirm your email address first. Open the link we sent to your inbox, then sign in.",
  user_already_exists: "An account with this email already exists. Sign in instead.",
  email_exists: "An account with this email already exists. Sign in instead.",
  weak_password: "Choose a stronger password: longer, and not a commonly used one.",
  signup_disabled: "Registration is currently closed.",
  email_provider_disabled: "Email sign-in is currently disabled.",
  email_address_invalid: "Enter a valid email address.",
  email_address_not_authorized: "This email address cannot receive confirmation emails from this project yet.",
  over_request_rate_limit: "Too many attempts. Wait a few minutes and try again.",
  over_email_send_rate_limit: "Too many emails were sent recently. Wait a few minutes and try again.",
  user_banned: "This account is disabled.",
};

export const GENERIC_AUTH_ERROR = "Something went wrong. Please try again.";

export function authErrorMessage(code: string | undefined | null): string {
  return (code && AUTH_ERROR_MESSAGES[code]) || GENERIC_AUTH_ERROR;
}
