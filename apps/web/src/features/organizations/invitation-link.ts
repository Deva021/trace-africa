/**
 * Invitation links carry the token in the URL fragment (`/invite#token=…`).
 * Browsers never send fragments to servers, so the token stays out of request
 * logs, proxies, analytics and Referer headers. The /invite page reads it on the
 * client and passes it to a Server Action in a POST body.
 */
export const INVITATION_PATH = "/invite";
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function buildInvitationUrl(origin: string, token: string): string {
  if (!TOKEN_PATTERN.test(token)) {
    throw new Error("Invalid invitation token");
  }
  return `${origin.replace(/\/+$/, "")}${INVITATION_PATH}#token=${token}`;
}

/** Extracts a well-formed token from a location hash such as "#token=…", else null. */
export function parseInvitationFragment(hash: string | null | undefined): string | null {
  if (!hash) return null;
  const params = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  const token = params.get("token");
  return token && TOKEN_PATTERN.test(token) ? token : null;
}

export function isInvitationToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}
