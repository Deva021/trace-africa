"use client";

import * as React from "react";
import Link from "next/link";
import { useActionState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Textarea } from "@/components/ui/form-fields";
import { FormAlert } from "@/features/auth/components/auth-field";
import { formatDate } from "@/features/organizations/format";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { OrganizationVerificationStatus } from "@/lib/types/domain";
import {
  submitVerificationAction,
  withdrawVerificationAction,
  type VerificationActionState,
} from "../actions";
import {
  ALLOWED_EVIDENCE_MIME_TYPES,
  MAX_EVIDENCE_FILE_BYTES,
  MAX_EVIDENCE_FILES_PER_REQUEST,
  type EvidenceDescriptor,
} from "../schemas";
import type {
  EvidenceWithSignedUrl,
  VerificationHistoryRow,
} from "../server/platform-admin";
import {
  EvidenceDocumentList,
  formatBytes,
  VerificationRequestBadge,
} from "./verification-badges";

function sanitizeFileName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/_+/g, "_");
  return cleaned.slice(0, 120) || "document";
}

export interface OrgVerificationPanelProps {
  organizationId: string;
  isOwner: boolean;
  isActiveOrganization: boolean;
  verificationStatus: OrganizationVerificationStatus;
  boundWalletAddress?: string | null;
  isRegisteredOnChain?: boolean;
  history: readonly VerificationHistoryRow[];
  evidence: readonly EvidenceWithSignedUrl[];
}

export function OrgVerificationPanel({
  organizationId,
  isOwner,
  isActiveOrganization,
  verificationStatus,
  boundWalletAddress = null,
  isRegisteredOnChain = false,
  history,
  evidence,
}: OrgVerificationPanelProps) {
  const [submitState, submitFormAction, submitPending] = useActionState(
    submitVerificationAction,
    { status: "idle" } as VerificationActionState,
  );
  const [withdrawState, withdrawFormAction, withdrawPending] = useActionState(
    withdrawVerificationAction,
    { status: "idle" } as VerificationActionState,
  );

  const [uploadedEvidence, setUploadedEvidence] = React.useState<EvidenceDescriptor[]>([]);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [uploading, setUploading] = React.useState(false);

  const openRequest = history.find(
    (entry) => entry.status === "submitted" || entry.status === "under_review",
  );
  const canSubmit =
    isOwner &&
    isActiveOrganization &&
    verificationStatus !== "verified" &&
    !openRequest;

  async function handleFileSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const fileList = event.target.files;
    if (!fileList || fileList.length === 0) return;

    setUploadError(null);
    const files = Array.from(fileList);
    if (uploadedEvidence.length + files.length > MAX_EVIDENCE_FILES_PER_REQUEST) {
      setUploadError(`Attach at most ${MAX_EVIDENCE_FILES_PER_REQUEST} files per request.`);
      event.target.value = "";
      return;
    }

    for (const file of files) {
      if (!(ALLOWED_EVIDENCE_MIME_TYPES as readonly string[]).includes(file.type)) {
        setUploadError(`Unsupported file type for "${file.name}". Use PDF, JPEG, PNG, or WebP.`);
        event.target.value = "";
        return;
      }
      if (file.size <= 0 || file.size > MAX_EVIDENCE_FILE_BYTES) {
        setUploadError(`"${file.name}" exceeds the 10 MiB limit.`);
        event.target.value = "";
        return;
      }
    }

    setUploading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const nextDescriptors: EvidenceDescriptor[] = [];

      for (const file of files) {
        const storagePath = `${organizationId}/verification/${crypto.randomUUID()}-${sanitizeFileName(file.name)}`;
        const { error } = await supabase.storage
          .from("organization-evidence")
          .upload(storagePath, file, {
            contentType: file.type,
            upsert: false,
          });
        if (error) {
          setUploadError(
            `Could not upload "${file.name}". Ensure you are an active Owner and the file meets storage rules.`,
          );
          return;
        }
        nextDescriptors.push({
          storage_path: storagePath,
          file_name: file.name,
          mime_type: file.type as EvidenceDescriptor["mime_type"],
          byte_size: file.size,
        });
      }

      setUploadedEvidence((prev) => [...prev, ...nextDescriptors]);
    } catch {
      setUploadError("Upload failed before reaching private storage. Check your connection and try again.");
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  return (
    <div className="space-y-6">
      {submitState.status === "error" && submitState.message ? (
        <FormAlert tone="error">{submitState.message}</FormAlert>
      ) : null}
      {submitState.status === "success" && submitState.message ? (
        <FormAlert tone="success">{submitState.message}</FormAlert>
      ) : null}
      {withdrawState.status === "error" && withdrawState.message ? (
        <FormAlert tone="error">{withdrawState.message}</FormAlert>
      ) : null}
      {withdrawState.status === "success" && withdrawState.message ? (
        <FormAlert tone="success">{withdrawState.message}</FormAlert>
      ) : null}

      {isOwner && (!boundWalletAddress || !isRegisteredOnChain) ? (
        <FormAlert tone="info">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="font-semibold">
                {!boundWalletAddress
                  ? "Solana signing wallet & on-chain registration not completed yet"
                  : `Wallet bound (${boundWalletAddress.slice(0, 6)}…${boundWalletAddress.slice(-4)}), but not registered on Solana Devnet yet`}
              </p>
              <p className="text-xs">
                {!boundWalletAddress
                  ? "You can submit documents here anytime, but platform admins cannot record Verified status on Solana until you bind a wallet and click \"Register on Solana\" in Organization Profile."
                  : "Connect your bound wallet in Organization Profile and click \"Register on Solana\" so the platform admin can record your verified status on chain."}
              </p>
            </div>
            <Link
              href={`/org/${organizationId}/settings`}
              className={buttonVariants({ size: "sm", variant: "outline" })}
            >
              {!boundWalletAddress ? "Set Up Solana Wallet" : "Register on Solana"}
            </Link>
          </div>
        </FormAlert>
      ) : isOwner && boundWalletAddress && isRegisteredOnChain ? (
        <FormAlert tone="success">
          Solana Devnet ready: organization account synced for bound wallet{" "}
          <span className="font-mono">
            {boundWalletAddress.slice(0, 6)}…{boundWalletAddress.slice(-4)}
          </span>
          .
        </FormAlert>
      ) : null}

      {openRequest ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>Active Verification Request</CardTitle>
              <VerificationRequestBadge status={openRequest.status} />
            </div>
            <CardDescription>
              Submitted {formatDate(openRequest.submitted_at)} by {openRequest.submitted_by_name}.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {openRequest.submission_notes ? (
              <p className="rounded-lg border border-[#EAE4D5] bg-[#F7F3E9] p-3 text-sm text-[#202725]">
                {openRequest.submission_notes}
              </p>
            ) : null}
            {isOwner && openRequest.status === "submitted" ? (
              <form action={withdrawFormAction}>
                <input type="hidden" name="organizationId" value={organizationId} />
                <input type="hidden" name="verificationId" value={openRequest.verification_id} />
                <Button
                  type="submit"
                  variant="outline"
                  size="sm"
                  loading={withdrawPending}
                  disabled={withdrawPending}
                >
                  Withdraw Request
                </Button>
              </form>
            ) : (
              <p className="text-xs text-[#4F5A56]">
                Platform administrators are reviewing your evidence. No edits can be made once under review.
              </p>
            )}
          </CardContent>
        </Card>
      ) : null}

      {canSubmit ? (
        <Card>
          <CardHeader>
            <CardTitle>Submit Organization Verification Request</CardTitle>
            <CardDescription>
              Upload business registration documents (private bucket, never public) and send them to TraceAfrica
              platform administrators for commercial eligibility review.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={submitFormAction} className="space-y-5">
              <input type="hidden" name="organizationId" value={organizationId} />
              <input
                type="hidden"
                name="evidenceJson"
                value={JSON.stringify(uploadedEvidence)}
              />

              <Field
                id="verification-evidence-upload"
                label="Supporting identity & registration documents"
                hint="Accepted: PDF, JPEG, PNG, WebP (up to 10 MiB each, max 5 files). Stored privately with RLS."
                error={uploadError ?? undefined}
              >
                <input
                  id="verification-evidence-upload"
                  type="file"
                  multiple
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  disabled={uploading || submitPending}
                  onChange={handleFileSelect}
                  className="block w-full rounded-lg border border-dashed border-[#DDD5C3] bg-[#F7F3E9] px-3 py-2.5 text-sm text-[#202725] file:mr-3 file:rounded-md file:border-0 file:bg-[#202725] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white hover:file:bg-[#143033]"
                />
              </Field>

              {uploadedEvidence.length > 0 ? (
                <ul className="divide-y divide-[#EAE4D5] rounded-xl border border-[#DDD5C3] bg-white">
                  {uploadedEvidence.map((item) => (
                    <li
                      key={item.storage_path}
                      className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-[#202725]">{item.file_name}</p>
                        <p className="text-xs text-[#4F5A56]">
                          {item.mime_type} · {formatBytes(item.byte_size)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setUploadedEvidence((prev) =>
                            prev.filter((entry) => entry.storage_path !== item.storage_path),
                          )
                        }
                        className="text-xs font-medium text-[#B91C1C] hover:underline"
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}

              <Field
                id="submission-notes"
                label="Context for reviewer"
                hint="Optional notes explaining registration authority, representative, or trade license details."
              >
                <Textarea
                  id="submission-notes"
                  name="submissionNotes"
                  maxLength={4000}
                  placeholder="e.g., Ethiopian Ministry of Trade export license & cooperative registration certificate attached."
                />
              </Field>

              <Button
                type="submit"
                loading={submitPending}
                disabled={uploading || submitPending}
              >
                {uploading ? "Uploading documents…" : "Submit for Platform Review"}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : !isOwner && !openRequest && verificationStatus !== "verified" ? (
        <FormAlert tone="info">
          Only an active <strong>Owner</strong> of this organization can submit verification documents.
        </FormAlert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Private Verification Documents</CardTitle>
          <CardDescription>
            Accessible only to active Owners/Editors of this organization and platform administrators via short-lived
            signed URLs.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <EvidenceDocumentList items={evidence} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Verification Decision History</CardTitle>
          <CardDescription>
            Historical verification submissions and platform decisions are preserved even if verification is later
            rejected or revoked.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="text-sm text-[#4F5A56]">
              No verification requests have been submitted yet. This organization remains{" "}
              <strong>self-registered (unverified)</strong>.
            </p>
          ) : (
            <ul className="space-y-3">
              {history.map((entry) => (
                <li
                  key={entry.verification_id}
                  className="rounded-xl border border-[#DDD5C3] bg-[#F7F3E9] p-4 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <VerificationRequestBadge status={entry.status} />
                    <span className="text-xs text-[#4F5A56]">
                      Submitted {formatDate(entry.submitted_at)}
                    </span>
                  </div>
                  {entry.submission_notes ? (
                    <p className="mt-2 text-[#4F5A56]">{entry.submission_notes}</p>
                  ) : null}
                  {entry.reviewed_at ? (
                    <div className="mt-3 border-t border-[#DDD5C3] pt-2.5 text-xs text-[#4F5A56]">
                      <p>
                        <strong>Decision by:</strong> {entry.reviewed_by_name} ·{" "}
                        {formatDate(entry.reviewed_at)}
                      </p>
                      {entry.review_reason ? (
                        <p className="mt-1">
                          <strong>Reason:</strong> {entry.review_reason}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
