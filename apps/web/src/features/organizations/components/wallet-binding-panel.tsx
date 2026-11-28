"use client";

import { useActionState, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form-fields";
import { FormAlert } from "@/features/auth/components/auth-field";
import {
  bindOrganizationWalletAction,
  createWalletChallengeAction,
  revokeOrganizationWalletAction,
  type WalletActionState,
  type WalletChallengeActionState,
} from "@/features/organizations/wallet-actions";

interface BoundWalletSummary {
  id: string;
  walletAddress: string;
  cluster: string;
  authorityStatus: "pending" | "active" | "revoked";
  verifiedAt: string | null;
}

interface WalletBindingPanelProps {
  organizationId: string;
  organizationPda: string;
  activeWallet: BoundWalletSummary | null;
}

const INITIAL_CHALLENGE_STATE: WalletChallengeActionState = { status: "idle" };
const INITIAL_WALLET_STATE: WalletActionState = { status: "idle" };

export function WalletBindingPanel({
  organizationId,
  organizationPda,
  activeWallet,
}: WalletBindingPanelProps) {
  const [walletAddressInput, setWalletAddressInput] = useState(
    activeWallet?.walletAddress ?? ""
  );
  const [challengeState, challengeAction, challengePending] = useActionState(
    createWalletChallengeAction,
    INITIAL_CHALLENGE_STATE
  );
  const [bindState, bindAction, bindPending] = useActionState(
    bindOrganizationWalletAction,
    INITIAL_WALLET_STATE
  );
  const [revokeState, revokeAction, revokePending] = useActionState(
    revokeOrganizationWalletAction,
    INITIAL_WALLET_STATE
  );

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-[#dce4e0] bg-[#f8faf9] p-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#546869]">
              Derived Solana Organization PDA
            </p>
            <p className="mt-1 break-all font-mono text-xs text-[#102325]">
              {organizationPda}
            </p>
          </div>
          {activeWallet ? (
            <Badge variant="available" dot>
              Active signer ({activeWallet.cluster})
            </Badge>
          ) : (
            <Badge variant="neutral" dot>
              No signer bound
            </Badge>
          )}
        </div>

        {activeWallet ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#dce4e0] pt-3">
            <div>
              <p className="text-xs text-[#546869]">Bound authority wallet</p>
              <p className="break-all font-mono text-xs font-semibold text-[#102325]">
                {activeWallet.walletAddress}
              </p>
            </div>
            <form action={revokeAction}>
              <input type="hidden" name="organizationId" value={organizationId} />
              <input type="hidden" name="walletId" value={activeWallet.id} />
              <Button
                type="submit"
                variant="outline"
                size="sm"
                disabled={revokePending}
              >
                {revokePending ? "Revoking..." : "Revoke wallet"}
              </Button>
            </form>
          </div>
        ) : null}
      </div>

      {revokeState.status === "error" ? (
        <FormAlert tone="error">{revokeState.message}</FormAlert>
      ) : null}
      {revokeState.status === "success" ? (
        <FormAlert tone="success">{revokeState.message}</FormAlert>
      ) : null}
      {bindState.status === "error" ? (
        <FormAlert tone="error">{bindState.message}</FormAlert>
      ) : null}
      {bindState.status === "success" ? (
        <FormAlert tone="success">{bindState.message}</FormAlert>
      ) : null}

      <form action={challengeAction} className="space-y-3">
        <input type="hidden" name="organizationId" value={organizationId} />
        <input type="hidden" name="cluster" value="devnet" />
        <Field id="walletAddress" label="Solana Authority Wallet Address (Devnet)" required>
          <Input
            id="walletAddress"
            name="walletAddress"
            value={walletAddressInput}
            onChange={(e) => setWalletAddressInput(e.target.value)}
            placeholder="Base58 Solana public key (32–44 characters)"
            className="font-mono text-xs"
            required
          />
        </Field>
        <Button type="submit" variant="secondary" disabled={challengePending}>
          {challengePending ? "Generating challenge..." : "1. Generate ownership challenge"}
        </Button>
      </form>

      {challengeState.status === "error" ? (
        <FormAlert tone="error">{challengeState.message}</FormAlert>
      ) : null}

      {challengeState.challenge ? (
        <form
          action={bindAction}
          className="space-y-3 rounded-lg border border-[#dce4e0] bg-white p-4"
        >
          <input type="hidden" name="organizationId" value={organizationId} />
          <input
            type="hidden"
            name="challengeId"
            value={challengeState.challenge.challengeId}
          />
          <input
            type="hidden"
            name="walletAddress"
            value={challengeState.challenge.walletAddress}
          />
          <input
            type="hidden"
            name="challengeMessage"
            value={challengeState.challenge.challengeMessage}
          />

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#546869]">
              Challenge Message to Sign
            </p>
            <pre className="mt-1 overflow-x-auto rounded bg-[#f4f7f5] p-3 font-mono text-xs text-[#102325]">
              {challengeState.challenge.challengeMessage}
            </pre>
          </div>

          <Field id="signature" label="2. Base58 Ed25519 Signature" required>
            <Input
              id="signature"
              name="signature"
              placeholder="Paste the Base58 detached signature from your Solana wallet"
              className="font-mono text-xs"
              required
            />
          </Field>

          <Button type="submit" disabled={bindPending}>
            {bindPending ? "Verifying & binding..." : "Verify signature & bind wallet"}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
