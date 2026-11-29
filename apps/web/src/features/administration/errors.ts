/**
 * Maps PostgreSQL / PostgREST errors from T1.5 verification and platform-admin
 * RPCs to safe user-facing messages. Internal database details are never exposed.
 */
export const ADMIN_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  "42501": "You do not have permission to perform this administrative or verification action.",
  "22023": "Some review details are invalid. Check the reason and try again.",
  "23505": "This conflicts with an open verification request or recent change. Refresh the page and try again.",
  "23514": "Submitted details violate field limits. Check the form and try again.",
  TA008: "Only active organizations can submit verification requests.",
  TA014: "This organization is already verified or already has an open verification request.",
  TA015: "One or more evidence documents could not be verified in private storage.",
  TA016: "Self-approval is prohibited: platform admins cannot review an organization they belong to or submitted.",
  TA017: "This verification request changed state before your decision was saved. Refresh and review again.",
  TA018: "This organization lifecycle transition is not allowed from its current state.",
};

export const GENERIC_ADMIN_ERROR =
  "Unable to save the verification decision. Refresh the page and try again.";

type ErrorLike = { code?: string | null; message?: string | null } | null | undefined;

export function administrationErrorMessage(
  error: ErrorLike,
  fallback: string = GENERIC_ADMIN_ERROR,
): string {
  if (!error) {
    return fallback;
  }
  if (error.code === "P0001") {
    const text = (error.message ?? "").toLowerCase();
    if (text.includes("append-only")) {
      return "Admin audit logs are immutable and cannot be modified.";
    }
  }
  return (error.code && ADMIN_ERROR_MESSAGES[error.code]) || fallback;
}
