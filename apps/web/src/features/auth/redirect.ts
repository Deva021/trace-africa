export const DEFAULT_AUTHENTICATED_PATH = "/account";

/**
 * Returns a same-origin relative path for post-login redirects, or the fallback.
 * Rejects absolute URLs, protocol-relative URLs ("//evil.test"), backslash tricks
 * and anything that would resolve to another origin.
 */
export function safeRedirectPath(value: unknown, fallback: string = DEFAULT_AUTHENTICATED_PATH): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 2048) {
    return fallback;
  }
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return fallback;
  }
  try {
    const base = "http://traceafrica.invalid";
    const resolved = new URL(value, base);
    if (resolved.origin !== base) {
      return fallback;
    }
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
}
