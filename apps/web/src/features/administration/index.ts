export const FEATURE_ID = "administration" as const;
export type { AppSurface, TypedActionError } from "@/lib/types/domain";
export {
  adminLifecycleSchema,
  adminReviewDecisionSchema,
  adminRevokeVerificationSchema,
  ALLOWED_EVIDENCE_MIME_TYPES,
  MAX_EVIDENCE_FILE_BYTES,
  MAX_EVIDENCE_FILES_PER_REQUEST,
  verificationSubmissionSchema,
  withdrawVerificationSchema,
} from "./schemas";
export { administrationErrorMessage, GENERIC_ADMIN_ERROR } from "./errors";
