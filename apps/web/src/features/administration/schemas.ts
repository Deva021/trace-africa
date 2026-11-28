import { z } from "zod";

export const ALLOWED_EVIDENCE_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const MAX_EVIDENCE_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_EVIDENCE_FILES_PER_REQUEST = 5;

export const evidenceDescriptorSchema = z.object({
  storage_path: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .refine((value) => !value.includes(".."), { error: "Invalid evidence path." }),
  file_name: z.string().trim().min(1, { error: "File name is required." }).max(255),
  mime_type: z.enum(ALLOWED_EVIDENCE_MIME_TYPES, {
    error: "Only PDF, JPEG, PNG, and WebP documents are allowed.",
  }),
  byte_size: z.number().int().positive().max(MAX_EVIDENCE_FILE_BYTES, {
    error: "Evidence files must be 10 MiB or smaller.",
  }),
});

export type EvidenceDescriptor = z.output<typeof evidenceDescriptorSchema>;

export const verificationSubmissionSchema = z.object({
  organizationId: z.uuid({ error: "Unknown organization." }),
  submissionNotes: z
    .string()
    .optional()
    .transform((value) => {
      const trimmed = (value ?? "").trim();
      return trimmed.length === 0 ? undefined : trimmed;
    })
    .pipe(z.string().max(4000, { error: "Use at most 4,000 characters for notes." }).optional()),
  evidence: z
    .array(evidenceDescriptorSchema)
    .max(MAX_EVIDENCE_FILES_PER_REQUEST, {
      error: "Attach at most 5 evidence documents per request.",
    })
    .default([]),
});

export const withdrawVerificationSchema = z.object({
  organizationId: z.uuid({ error: "Unknown organization." }),
  verificationId: z.uuid({ error: "Unknown verification request." }),
});

export const adminReviewDecisionSchema = z
  .object({
    organizationId: z.uuid({ error: "Unknown organization." }),
    verificationId: z.uuid({ error: "Unknown verification request." }),
    decision: z.enum(["start_review", "approve", "reject"], {
      error: "Choose a valid review decision.",
    }),
    reason: z.string().trim().max(4000, { error: "Reason must be at most 4,000 characters." }),
  })
  .refine(
    (value) => value.decision === "start_review" || value.reason.length >= 5,
    {
      error: "Provide a clear review reason of at least 5 characters.",
      path: ["reason"],
    },
  );

export const adminRevokeVerificationSchema = z.object({
  organizationId: z.uuid({ error: "Unknown organization." }),
  reason: z
    .string()
    .trim()
    .min(5, { error: "Provide a revocation reason of at least 5 characters." })
    .max(4000, { error: "Reason must be at most 4,000 characters." }),
});

export const adminLifecycleSchema = z.object({
  organizationId: z.uuid({ error: "Unknown organization." }),
  lifecycleStatus: z.enum(["active", "suspended"], {
    error: "Choose a valid organization status.",
  }),
  reason: z
    .string()
    .trim()
    .min(5, { error: "Provide a reason of at least 5 characters." })
    .max(4000, { error: "Reason must be at most 4,000 characters." }),
});

export type AdminReviewDecisionInput = z.output<typeof adminReviewDecisionSchema>;
export type AdminRevokeVerificationInput = z.output<typeof adminRevokeVerificationSchema>;
export type AdminLifecycleInput = z.output<typeof adminLifecycleSchema>;
