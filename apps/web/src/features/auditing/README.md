# Auditing feature (T3.6)

Read-only supply-chain auditing engine (`evaluator.ts`), server runner (`server/audits.ts`), API route (`/api/audits/run`), and organization dashboard UI (`/org/[orgId]/audits`).

- Recomputes canonical SHA-256 commitments and compares them against the stored DB record hash and live Solana Devnet `BatchAccount`.
- Checks 2-to-1 transformation lineage mass balance, commodity consistency, unit consistency, declared sources, evidence presence, and upstream correction review flags.
- Automatic audit triggers after batch finalization and transformation reconciliation; manual runs available from the dashboard.
