export const FEATURE_ID = "auth" as const;
export type { WalletConnectionSummary } from "@/lib/types/domain";
export { authErrorMessage } from "./errors";
export { DEFAULT_AUTHENTICATED_PATH, safeRedirectPath } from "./redirect";
export { registerSchema, signInSchema } from "./schemas";
