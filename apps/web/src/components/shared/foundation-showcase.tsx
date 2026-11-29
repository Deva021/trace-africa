"use client";

import * as React from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  EmptyState,
  ErrorState,
  Eyebrow,
  Field,
  Input,
  LoadingState,
  Select,
} from "@/components/ui";
import {
  TransactionProgress,
  VerificationBadge,
  WalletStatus,
} from "@/components/shared";
import type { ChainOperationLifecycleState } from "@/lib/types/domain";

const LIFECYCLE_OPTIONS: readonly ChainOperationLifecycleState[] = [
  "preparing",
  "awaiting_wallet",
  "submitted",
  "syncing",
  "confirmed",
  "rejected",
  "failed",
];

/** Interactive UI foundation showcase for verifying design primitives and chain lifecycle states. */
export function FoundationShowcase({
  programId,
  platformConfigPda,
}: {
  programId: string;
  platformConfigPda: string;
}) {
  const [activeStateView, setActiveStateView] = React.useState<
    "loading" | "error" | "empty"
  >("loading");
  const [txState, setTxState] =
    React.useState<ChainOperationLifecycleState>("syncing");
  const [reviewOpen, setReviewOpen] = React.useState(false);

  return (
    <section id="ui-foundation" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow tone="copper">Interactive UI States</Eyebrow>
          <h2 className="mt-3 text-2xl font-medium tracking-[-0.03em] text-[#202725] sm:text-3xl">
            Honest chain lifecycle &amp; workspace primitives
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[#4F5A56]">
            Interactive preview of shared UI states. Labels below demonstrate state behavior only and
            never show green confirmation until Solana finality and PostgreSQL reconciliation both complete.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setReviewOpen(true)}>
          Preview Signing Dialog
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Loading, Error &amp; Empty States</CardTitle>
            <CardDescription>
              Consistent route boundaries across Public, Organization, and Admin areas.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={activeStateView === "loading" ? "primary" : "outline"}
                onClick={() => setActiveStateView("loading")}
              >
                Loading
              </Button>
              <Button
                size="sm"
                variant={activeStateView === "error" ? "primary" : "outline"}
                onClick={() => setActiveStateView("error")}
              >
                Error
              </Button>
              <Button
                size="sm"
                variant={activeStateView === "empty" ? "primary" : "outline"}
                onClick={() => setActiveStateView("empty")}
              >
                Empty
              </Button>
            </div>

            {activeStateView === "loading" ? (
              <LoadingState
                title="Reconciling batch state"
                description="Checking Solana Devnet commitment against Supabase projection."
                rows={3}
              />
            ) : activeStateView === "error" ? (
              <ErrorState
                title="Wallet signature mismatch"
                code="UNAUTHORIZED_WALLET"
                message="Connected wallet does not match the organization's bound Solana authority."
                onRetry={() => setActiveStateView("loading")}
              />
            ) : (
              <EmptyState
                badge="Ready"
                title="No source lots recorded"
                description="Create an agricultural or mineral source lot to begin traceability."
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Transaction Progress Stepper</CardTitle>
            <CardDescription>
              Synchronization lag is presented transparently so users never retry paid transfers.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {LIFECYCLE_OPTIONS.map((state) => (
                <button
                  key={state}
                  type="button"
                  onClick={() => setTxState(state)}
                  className={
                    txState === state
                      ? "rounded-sm border border-[#143D32] bg-[#143D32] px-2.5 py-1 font-mono text-[11px] font-medium text-[#F7F3E9]"
                      : "rounded-sm border border-[#DDD5C3] bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-[#4F5A56] transition-colors hover:bg-[#EFE9DA]"
                  }
                >
                  {state}
                </button>
              ))}
            </div>
            <TransactionProgress
              state={txState}
              operationLabel="Batch Registration · register_batch"
              signature={
                txState === "submitted" || txState === "syncing" || txState === "confirmed"
                  ? "5xK9...SamplePreviewSignature"
                  : undefined
              }
            />
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Non-Conflated Verification &amp; Devnet Anchors</CardTitle>
          <CardDescription>
            Platform identity checks, cryptographic integrity, and third-party evidence remain visually distinct.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-2">
          <div className="space-y-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#4F5A56]">
              Verification Tiers
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <VerificationBadge level="self_registered" showDetail />
              <VerificationBadge level="platform_verified" showDetail />
              <VerificationBadge level="cryptographically_verified" showDetail />
              <VerificationBadge level="independently_supported" showDetail />
            </div>
          </div>
          <div className="space-y-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#4F5A56]">
              Active Devnet Program References
            </p>
            <div className="space-y-2.5 rounded-lg border border-[#EAE4D5] bg-[#F7F3E9]/60 p-4 text-xs">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#4F5A56]">
                  Anchor Program ID
                </span>
                <p className="mt-0.5 break-all font-mono font-medium text-[#143D32]">{programId}</p>
              </div>
              <div>
                <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#4F5A56]">
                  PlatformConfig PDA
                </span>
                <p className="mt-0.5 break-all font-mono font-medium text-[#202725]">{platformConfigPda}</p>
              </div>
              <div className="pt-1">
                <WalletStatus wallet={{ state: "unlinked" }} />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Review Transaction Before Signing"
        description="Organizations inspect exact terms, quantities, and authority targets prior to wallet approval."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setReviewOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={() => setReviewOpen(false)}>
              Close Preview
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-sm">
          <div className="grid gap-3 rounded-lg border border-[#EAE4D5] bg-[#F7F3E9]/60 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#4F5A56]">Action</span>
              <Badge variant="available">Preview Only</Badge>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#4F5A56]">Network</span>
              <span className="font-mono text-xs text-[#202725]">Solana Devnet</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#4F5A56]">Required Signer</span>
              <span className="font-mono text-xs text-[#202725]">Bound Org Authority</span>
            </div>
          </div>
          <Field id="preview-note" label="Sample Input Preview" hint="Interactive form controls inside modal dialogs.">
            <Input id="preview-note" defaultValue="FOB Djibouti · Washed Arabica Lot" readOnly />
          </Field>
          <Field id="preview-method" label="Settlement Method">
            <Select id="preview-method" defaultValue="sol" disabled>
              <option value="sol">Devnet SOL (Atomic Anchor Settlement)</option>
            </Select>
          </Field>
        </div>
      </Dialog>
    </section>
  );
}
