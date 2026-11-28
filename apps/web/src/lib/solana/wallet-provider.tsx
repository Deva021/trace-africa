"use client";

import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import "@solana/wallet-adapter-react-ui/styles.css";
import { useMemo } from "react";
import { solanaRpcUrl } from "./config";

/**
 * Solana connection + wallet context for the organization and admin areas only.
 * `wallets` is empty on purpose: Phantom and other modern wallets register through the
 * Wallet Standard automatically, so no wallet-specific packages are bundled.
 */
export function SolanaWalletProvider({ children }: { children: React.ReactNode }) {
  const endpoint = useMemo(() => solanaRpcUrl(), []);
  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={[]} autoConnect>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
