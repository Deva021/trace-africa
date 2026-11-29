/**
 * Pure logic for the workspace "Next steps" panel: a setup checklist plus a short inbox
 * of things that are waiting on THIS organization. Kept free of I/O so it is unit-tested.
 */

export type GuideStep = { id: string; title: string; detail: string; href: string; done: boolean };
export type GuideAction = { id: string; title: string; detail: string; href: string };

export type GuideFacts = {
  orgId: string;
  isOwner: boolean;
  canEdit: boolean;
  walletBound: boolean;
  registeredOnChain: boolean;
  verified: boolean;
  lotCount: number;
  publishedLotCount: number;
  tradedOrTransferred: boolean;
  sales: {
    id: string;
    role: "seller" | "buyer";
    status: string;
    method: string;
    counterparty: string;
    lotName: string;
    shipped: boolean;
    bankSubmitted: boolean;
  }[];
  incomingTransfers: { id: string; from: string; lotName: string; saleLinked: boolean }[];
};

export function buildWorkspaceGuide(f: GuideFacts): { steps: GuideStep[]; actions: GuideAction[]; setupComplete: boolean } {
  const base = `/org/${f.orgId}`;
  const ownerOnly = f.isOwner ? "" : " Only an Owner can do this; ask yours.";
  const steps: GuideStep[] = [
    {
      id: "wallet",
      title: "Connect a signing wallet",
      detail: `Link the organization's Phantom wallet (Devnet). It signs everything you record on Solana.${ownerOnly}`,
      href: `${base}/settings`,
      done: f.walletBound,
    },
    {
      id: "register",
      title: "Register on Solana",
      detail: `One free Devnet transaction creates your organization's on-chain account.${ownerOnly}`,
      href: `${base}/settings`,
      done: f.registeredOnChain,
    },
    {
      id: "verify",
      title: "Get verified",
      detail: "Submit your identity evidence. Verified organizations can buy and sell.",
      href: `${base}/verification`,
      done: f.verified,
    },
    {
      id: "lot",
      title: "Record your first lot",
      detail: "Describe a coffee or mineral lot and attach private evidence.",
      href: `${base}/batches/new`,
      done: f.lotCount > 0,
    },
    {
      id: "publish",
      title: "Publish a lot on Solana",
      detail: "Publishing locks the record and gives the lot a public QR passport.",
      href: `${base}/batches`,
      done: f.publishedLotCount > 0,
    },
    {
      id: "trade",
      title: "Sell or hand over a lot",
      detail: "Send an offer to a verified buyer, or transfer custody to a partner.",
      href: `${base}/sales`,
      done: f.tradedOrTransferred,
    },
  ];

  const actions: GuideAction[] = [];
  if (f.canEdit) {
    for (const s of f.sales) {
      const sale = `${base}/sales`;
      if (s.role === "buyer" && s.status === "proposed") {
        actions.push({ id: `accept-${s.id}`, title: `Review the offer from ${s.counterparty}`, detail: `${s.lotName}: accept it to continue.`, href: sale });
      } else if (s.role === "seller" && (s.status === "accepted" || s.status === "paid") && !s.shipped) {
        actions.push({ id: `ship-${s.id}`, title: `Ship ${s.lotName} to ${s.counterparty}`, detail: "The buyer accepted your offer.", href: sale });
      } else if (s.role === "buyer" && s.status === "accepted" && s.method === "sol" && s.shipped) {
        actions.push({ id: `pay-${s.id}`, title: `Pay & receive ${s.lotName}`, detail: `${s.counterparty} shipped it. One signature pays and takes custody.`, href: sale });
      } else if (s.role === "buyer" && s.status === "accepted" && s.method === "bank" && !s.bankSubmitted) {
        actions.push({ id: `bank-${s.id}`, title: `Submit bank payment for ${s.lotName}`, detail: "Upload the receipt so the platform can confirm payment.", href: sale });
      } else if (s.role === "buyer" && s.status === "paid" && s.shipped) {
        actions.push({ id: `receive-${s.id}`, title: `Receive ${s.lotName}`, detail: `${s.counterparty} shipped it and payment is confirmed.`, href: sale });
      }
    }
    for (const t of f.incomingTransfers) {
      if (t.saleLinked) continue; // shown through its sale above
      actions.push({ id: `custody-${t.id}`, title: `Accept ${t.lotName} from ${t.from}`, detail: "A partner is handing this lot to you.", href: `${base}/transfers` });
    }
  }

  return { steps, actions, setupComplete: steps.every((s) => s.done) };
}
