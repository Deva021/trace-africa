/** Exact SOL decimal string → lamports (no floating point). Up to 9 fractional digits. */
export function solToLamports(sol: string): bigint {
  const match = /^(\d{1,6})(?:\.(\d{1,9}))?$/.exec(sol.trim());
  if (!match) throw new Error(`Invalid SOL amount: "${sol}"`);
  return BigInt(match[1]) * BigInt(1_000_000_000) + BigInt((match[2] ?? "").padEnd(9, "0"));
}
