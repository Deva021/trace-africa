/**
 * Maps database/PostgREST errors from organization RPCs and RLS writes to safe,
 * user-facing messages. The TA0xx codes are raised by the T1.4 migration
 * (supabase/migrations/20261128180000_organization_onboarding_invitations.sql).
 * Unknown errors get a generic message so internal details never reach users.
 */
export const ORGANIZATION_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  "42501": "You do not have permission to do that in this organization.",
  "22023": "Some of the information is not valid. Check the form and try again.",
  "23514": "Some of the information is not valid. Check the form and try again.",
  "23505": "This conflicts with a change made elsewhere. Refresh the page and try again.",
  TA001: "This invitation link is not valid. Ask the organization Owner for a new invitation.",
  TA002: "This invitation has expired. Ask the organization Owner to send a new one.",
  TA003: "This invitation is no longer valid. Ask the organization Owner for a new invitation.",
  TA004: "This invitation has already been accepted.",
  TA005: "This invitation was issued for a different email address. Sign in with the invited address to accept it.",
  TA006: "Verify your email address before accepting invitations.",
  TA007: "You are already a member of this organization.",
  TA008: "This organization is not active, so its membership cannot change right now.",
  TA009: "Confirm that this person should get full Owner control.",
  TA010: "You cannot invite yourself.",
  TA011: "This organization has too many open invitations. Revoke unused invitations first.",
  TA012: "This form was already submitted. Reload the page and try again.",
  TA013: "Only pending invitations can be revoked.",
  TA019: "This wallet ownership challenge was not found or has already been used.",
  TA020: "This wallet ownership challenge has expired. Request a new challenge.",
  TA021: "This wallet is not an active bound authority for the organization.",
  TA022: "On-chain status does not match the organization's platform verification status.",
  TA023: "This wallet is already the signing wallet of another organization. Use a separate wallet per organization.",
  TA024: "Too many wallet challenges were requested. Wait a few minutes and try again.",
};

export const GENERIC_ORGANIZATION_ERROR = "Something went wrong and nothing was changed. Check your connection and try again.";

export const LAST_OWNER_MESSAGE =
  "An organization must keep at least one active Owner. Make another member an Owner first.";
export const REMOVED_MEMBER_MESSAGE = "Removed members can only rejoin through a new invitation.";

type ErrorLike = { code?: string | null; message?: string | null } | null | undefined;

export function organizationErrorMessage(error: ErrorLike): string {
  if (!error) {
    return GENERIC_ORGANIZATION_ERROR;
  }
  if (error.code === "P0001") {
    const text = (error.message ?? "").toLowerCase();
    if (text.includes("at least one active owner")) return LAST_OWNER_MESSAGE;
    if (text.includes("removed membership")) return REMOVED_MEMBER_MESSAGE;
    return GENERIC_ORGANIZATION_ERROR;
  }
  return (error.code && ORGANIZATION_ERROR_MESSAGES[error.code]) || GENERIC_ORGANIZATION_ERROR;
}
