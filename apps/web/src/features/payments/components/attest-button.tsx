"use client";

import { Button } from "@/components/ui/button";
import { ChainNoticeView, WalletGate } from "@/components/shared/chain-notice";
import { postJson, useChainAction } from "@/components/shared/use-chain-action";
import { hexToBytes32 } from "@/features/batches/canonical-hash";
import { buildAttestBankPaymentIx } from "@/lib/solana/program";

/** Platform admin wallet signs `attest_bank_payment` binding the sale terms and the review decision hash. */
export function AttestButton(props: { saleId: string; termsHash: string; decisionHash: string; platformAdminWallet: string | null }) {
  const { run, busy, notice, connectedWallet, connection } = useChainAction();
  return (
    <div className="space-y-2">
      <WalletGate boundWallet={props.platformAdminWallet} connectedWallet={connectedWallet} />
      <Button
        size="sm"
        disabled={Boolean(busy) || !connectedWallet || connectedWallet !== props.platformAdminWallet}
        onClick={() =>
          run({
            key: props.saleId,
            build: (signer) => buildAttestBankPaymentIx(connection, signer, props.saleId, hexToBytes32(props.termsHash), hexToBytes32(props.decisionHash)),
            sync: (sig) => postJson("/api/sales/sync", { saleId: props.saleId, txSignature: sig, action: "attest" }),
            success: "Attestation recorded on Solana. The sale is paid; the buyer can now accept the sale-linked custody transfer.",
          })
        }
      >
        Sign on-chain attestation
      </Button>
      <ChainNoticeView notice={notice} />
    </div>
  );
}
