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

/** Interactive UI foundation showcase for verifying design primitives and states. */
export function FoundationShowcase({ programId, platformConfigPda }: { programId: string; platformConfigPda: string }) {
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
          <Badge variant="ochre">T1.2 Design System & State Primitives</Badge>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#102325]">
            Reusable UI, verification badges & honest chain states
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#4a5d5e]">
            Interactive preview of shared primitives for Task 1.2. Labels below
            demonstrate UI states only and do not represent live database or
            Solana Devnet records.
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setReviewOpen(true)}>
          Preview Signing Review Dialog
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Functional Loading, Error & Empty States</CardTitle>
            <CardDescription>
              Shared state components wired to route boundaries across Public,
              Organization, and Admin areas.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant={activeStateView === "loading" ? "primary" : "outline"}
                onClick={() => setActiveStateView("loading")}
              >
                Loading State
              </Button>
              <Button
                size="sm"
                variant={activeStateView === "error" ? "primary" : "outline"}
                onClick={() => setActiveStateView("error")}
              >
                Error State
              </Button>
              <Button
                size="sm"
                variant={activeStateView === "empty" ? "primary" : "outline"}
                onClick={() => setActiveStateView("empty")}
              >
                Empty State
              </Button>
            </div>

            {activeStateView === "loading" ? (
              <LoadingState
                title="Syncing batch lineage"
                description="Verifying Solana account commitment and Postgres projection."
                rows={3}
              />
            ) : null}

            {activeStateView === "error" ? (
              <ErrorState
                code="UNAUTHORIZED_WALLET"
                title="Wallet signature rejected"
                message="Connected wallet does not match the organization's bound Devnet authority signer."
                onRetry={() => setActiveStateView("loading")}
              />
            ) : null}

            {activeStateView === "empty" ? (
              <EmptyState
                badge="No batches yet"
                title="Register your first source lot"
                description="Verified or self-registered organizations can save drafts before signing batch commitments on Solana."
                action={
                  <Button size="sm" variant="outline" disabled>
                    Available in T2.2
                  </Button>
                }
              />
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Non-Conflated Trust & Wallet Indicators</CardTitle>
            <CardDescription>
              Distinct labels separate org review, on-chain signature integrity,
              and independent third-party evidence.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <VerificationBadge level="self_registered" />
              <VerificationBadge level="platform_verified" />
              <VerificationBadge level="cryptographically_verified" />
              <VerificationBadge level="independently_supported" />
            </div>

            <div className="space-y-2 border-t border-[#eef2ef] pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#546869]">
                Separate Wallet Authority States
              </p>
              <div className="flex flex-wrap gap-2">
                <WalletStatus wallet={{ state: "unlinked" }} />
                <WalletStatus
                  wallet={{
                    state: "connected",
                    publicKey: "7xK9pQ2vB8nR4mPq",
                  }}
                />
              </div>
            </div>

            <div className="grid gap-3 border-t border-[#eef2ef] pt-4 sm:grid-cols-2">
              <Field id="demo-commodity" label="Commodity template" hint="Category-agnostic schema">
                <Select id="demo-commodity" defaultValue="coffee">
                  <option value="coffee">Ethiopian Coffee</option>
                  <option value="sesame">Ethiopian Sesame</option>
                  <option value="mineral">Mineral / Gemstone</option>
                </Select>
              </Field>
              <Field id="demo-qty" label="Declared quantity (kg)" hint="Exact minor/unit precision">
                <Input id="demo-qty" type="number" defaultValue={600} min={1} />
              </Field>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Chain Operation Lifecycle Display</CardTitle>
              <CardDescription>
                Distinguishes RPC submission, finality, and database sync so
                users never retry a settled payment.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {LIFECYCLE_OPTIONS.map((stateOption) => (
                <Button
                  key={stateOption}
                  size="sm"
                  variant={txState === stateOption ? "secondary" : "outline"}
                  onClick={() => setTxState(stateOption)}
                >
                  {stateOption.replace("_", " ")}
                </Button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <TransactionProgress
            state={txState}
            operationLabel="register_batch · Jimma Washed Arabica (Sample)"
            signature={
              txState === "submitted" ||
              txState === "syncing" ||
              txState === "confirmed"
                ? "5vR8...demoSig9xKp"
                : undefined
            }
          />
        </CardContent>
      </Card>

      <Card className="border-[#0d6e52]/30 bg-[#f4f8f6]">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5">
                <Badge variant="available" dot>
                  T1.6 Solana Devnet
                </Badge>
                <span className="text-xs font-semibold text-[#0d6e52]">Anchor Program</span>
              </div>
              <CardTitle className="mt-1">Anchor Program Foundation & Deployment State</CardTitle>
            </div>
            <a
              href={`https://explorer.solana.com/address/${programId}?cluster=devnet`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center text-xs font-medium text-[#0d6e52] hover:underline"
            >
              View on Solana Explorer ↗
            </a>
          </div>
          <CardDescription>
            On-chain program enforcing platform governance, organization authority verification, and PDA commitments.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-[#dce4e0] bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#546869]">Program ID (Devnet)</p>
              <p className="mt-1 font-mono text-xs font-medium text-[#102325] break-all">{programId}</p>
            </div>
            <div className="rounded-lg border border-[#dce4e0] bg-white p-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#546869]">PlatformConfig PDA</p>
              <p className="mt-1 font-mono text-xs font-medium text-[#102325] break-all">{platformConfigPda}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-[#546869]">Supported Instructions:</span>
            <Badge variant="neutral">initialize_platform</Badge>
            <Badge variant="neutral">register_organization</Badge>
            <Badge variant="neutral">set_organization_verification</Badge>
            <Badge variant="neutral">set_organization_active</Badge>
            <Badge variant="neutral">admin_reassign_organization_authority</Badge>
            <Badge variant="neutral">propose / accept_platform_admin</Badge>
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Review Transaction Before Signing"
        description="Pre-sign summary required before any wallet prompt."
        footer={
          <>
            <Button variant="outline" onClick={() => setReviewOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={() => setReviewOpen(false)}>
              Acknowledge Preview
            </Button>
          </>
        }
      >
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-4 border-b border-[#eef2ef] pb-2">
            <dt className="text-[#4a5d5e]">Instruction</dt>
            <dd className="font-mono font-medium text-[#102325]">
              transform_two_batches
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-b border-[#eef2ef] pb-2">
            <dt className="text-[#4a5d5e]">Inputs</dt>
            <dd className="tabular-nums text-[#102325]">600 kg + 400 kg</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-[#4a5d5e]">Recorded Output / Loss</dt>
            <dd className="tabular-nums text-[#102325]">950 kg (50 kg loss)</dd>
          </div>
        </dl>
      </Dialog>
    </section>
  );
}
