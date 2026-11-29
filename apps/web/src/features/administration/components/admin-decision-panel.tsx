"use client";

import * as React from "react";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Textarea } from "@/components/ui/form-fields";
import { FormAlert } from "@/features/auth/components/auth-field";
import type { Database } from "@/lib/supabase/database.types";
import {
  reviewVerificationAction,
  revokeVerificationAction,
  setOrganizationLifecycleAction,
  type VerificationActionState,
} from "../actions";
import type { VerificationHistoryRow } from "../server/platform-admin";
import { VerificationRequestBadge } from "./verification-badges";

export interface AdminDecisionPanelProps {
  organizationId: string;
  verificationStatus: Database["public"]["Enums"]["organization_verification_status"];
  lifecycleStatus: Database["public"]["Enums"]["organization_lifecycle_status"];
  openRequest: VerificationHistoryRow | null;
  hasConflictOfInterest: boolean;
}

export function AdminDecisionPanel({
  organizationId,
  verificationStatus,
  lifecycleStatus,
  openRequest,
  hasConflictOfInterest,
}: AdminDecisionPanelProps) {
  const [reviewState, reviewAction, reviewPending] = useActionState(
    reviewVerificationAction,
    { status: "idle" } as VerificationActionState,
  );
  const [revokeState, revokeAction, revokePending] = useActionState(
    revokeVerificationAction,
    { status: "idle" } as VerificationActionState,
  );
  const [lifecycleState, lifecycleAction, lifecyclePending] = useActionState(
    setOrganizationLifecycleAction,
    { status: "idle" } as VerificationActionState,
  );
  const [reviewReasonError, setReviewReasonError] = React.useState<string | null>(null);

  return (
    <div className="space-y-6">
      {hasConflictOfInterest ? (
        <FormAlert tone="error">
          <strong>Self-approval blocked:</strong> You are an active member of this organization. Platform
          accountability rules prohibit reviewing, approving, revoking, or changing lifecycle for an organization you
          belong to.
        </FormAlert>
      ) : null}

      {reviewState.status === "error" && reviewState.message ? (
        <FormAlert tone="error">{reviewState.message}</FormAlert>
      ) : null}
      {reviewState.status === "success" && reviewState.message ? (
        <FormAlert tone="success">{reviewState.message}</FormAlert>
      ) : null}
      {revokeState.status === "error" && revokeState.message ? (
        <FormAlert tone="error">{revokeState.message}</FormAlert>
      ) : null}
      {revokeState.status === "success" && revokeState.message ? (
        <FormAlert tone="success">{revokeState.message}</FormAlert>
      ) : null}
      {lifecycleState.status === "error" && lifecycleState.message ? (
        <FormAlert tone="error">{lifecycleState.message}</FormAlert>
      ) : null}
      {lifecycleState.status === "success" && lifecycleState.message ? (
        <FormAlert tone="success">{lifecycleState.message}</FormAlert>
      ) : null}

      {openRequest ? (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>Review Open Verification Request</CardTitle>
              <VerificationRequestBadge status={openRequest.status} />
            </div>
            <CardDescription>
              Every approval or rejection records your admin ID, timestamp, and reason in the immutable audit log.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              action={reviewAction}
              className="space-y-4"
              onSubmit={(event) => {
                const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
                const decision = submitter?.value ?? "";
                const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim();
                if ((decision === "approve" || decision === "reject") && reason.length < 5) {
                  event.preventDefault();
                  setReviewReasonError("Provide a clear review reason of at least 5 characters.");
                } else {
                  setReviewReasonError(null);
                }
              }}
            >
              <input type="hidden" name="organizationId" value={organizationId} />
              <input type="hidden" name="verificationId" value={openRequest.verification_id} />

              <Field
                id="admin-review-reason"
                label="Review decision reason"
                required
                error={reviewReasonError ?? undefined}
                hint="Minimum 5 characters for approve/reject. Visible to organization members and recorded in the audit log."
              >
                <Textarea
                  id="admin-review-reason"
                  name="reason"
                  maxLength={4000}
                  hasError={Boolean(reviewReasonError)}
                  disabled={hasConflictOfInterest || reviewPending}
                  onChange={() => {
                    if (reviewReasonError) setReviewReasonError(null);
                  }}
                  placeholder="Document which registration details and evidence files were verified or why evidence was insufficient."
                />
              </Field>

              <div className="flex flex-wrap gap-2">
                {openRequest.status === "submitted" ? (
                  <Button
                    type="submit"
                    name="decision"
                    value="start_review"
                    variant="outline"
                    disabled={hasConflictOfInterest || reviewPending}
                    loading={reviewPending}
                  >
                    Mark Under Review
                  </Button>
                ) : null}
                <Button
                  type="submit"
                  name="decision"
                  value="approve"
                  variant="primary"
                  disabled={hasConflictOfInterest || reviewPending}
                  loading={reviewPending}
                >
                  Approve &amp; Verify Organization
                </Button>
                <Button
                  type="submit"
                  name="decision"
                  value="reject"
                  variant="danger"
                  disabled={hasConflictOfInterest || reviewPending}
                  loading={reviewPending}
                >
                  Reject Verification
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {verificationStatus === "verified" ? (
        <Card>
          <CardHeader>
            <CardTitle>Revoke Platform Verification</CardTitle>
            <CardDescription>
              Revocation removes commercial eligibility without erasing historical verification records.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={revokeAction} className="space-y-4">
              <input type="hidden" name="organizationId" value={organizationId} />
              <Field
                id="admin-revoke-reason"
                label="Revocation reason"
                required
                hint="Minimum 5 characters. Logged permanently in admin_audit_logs."
              >
                <Textarea
                  id="admin-revoke-reason"
                  name="reason"
                  required
                  minLength={5}
                  maxLength={4000}
                  disabled={hasConflictOfInterest || revokePending}
                  placeholder="Specify why verified status is being revoked."
                />
              </Field>
              <Button
                type="submit"
                variant="danger"
                disabled={hasConflictOfInterest || revokePending}
                loading={revokePending}
              >
                Revoke Verification
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {lifecycleStatus !== "closed" ? (
        <Card>
          <CardHeader>
            <CardTitle>
              {lifecycleStatus === "active" ? "Suspend Organization" : "Reactivate Organization"}
            </CardTitle>
            <CardDescription>
              Suspending an organization pauses invitations and new verification submissions while preserving history.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form action={lifecycleAction} className="space-y-4">
              <input type="hidden" name="organizationId" value={organizationId} />
              <input
                type="hidden"
                name="lifecycleStatus"
                value={lifecycleStatus === "active" ? "suspended" : "active"}
              />
              <Field
                id="admin-lifecycle-reason"
                label="Lifecycle change reason"
                required
                hint="Minimum 5 characters. Recorded in the platform audit log."
              >
                <Textarea
                  id="admin-lifecycle-reason"
                  name="reason"
                  required
                  minLength={5}
                  maxLength={4000}
                  disabled={hasConflictOfInterest || lifecyclePending}
                  placeholder="Document reason for suspending or reactivating this organization."
                />
              </Field>
              <Button
                type="submit"
                variant={lifecycleStatus === "active" ? "secondary" : "primary"}
                disabled={hasConflictOfInterest || lifecyclePending}
                loading={lifecyclePending}
              >
                {lifecycleStatus === "active" ? "Suspend Organization" : "Reactivate Organization"}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
