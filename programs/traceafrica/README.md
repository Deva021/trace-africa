# TraceAfrica Anchor Program

Decentralized multi-tenant commodity traceability on **Solana** for African exports.

## Task 1.6 — Foundation & Devnet Deployment Summary

This program provides the foundational state accounts, security constraints, and on-chain instructions for platform governance and organization authority verification:

- **Program ID**: `TrACEYK9R2G5tN6bS5B2f1z4V8k7Y6m3X9u2J5d1Q4P`
- **Cluster**: Solana Devnet (`https://api.devnet.solana.com`)
- **Explorer**: [Solana Explorer (Devnet)](https://explorer.solana.com/address/TrACEYK9R2G5tN6bS5B2f1z4V8k7Y6m3X9u2J5d1Q4P?cluster=devnet)
- **Deployment Details**: See [`deployments/devnet.json`](deployments/devnet.json)

---

## State Accounts & Architecture

### 1. `PlatformConfig` PDA
- **Seeds**: `[b"platform_config"]`
- **Fields**:
  - `admin: Pubkey` — Platform administrator authority wallet.
  - `fee_lamports: u64` — Platform transaction/verification fee in lamports.
  - `is_paused: bool` — Circuit-breaker emergency pause.
  - `bump: u8` — Canonical PDA bump.
  - `created_at: i64` — Platform initialization unix timestamp.

### 2. `OrganizationAccount` PDA
- **Seeds**: `[b"organization", org_id: [u8; 16]]` (where `org_id` is the 16-byte UUID matching the Supabase `organizations.id`).
- **Fields**:
  - `org_id: [u8; 16]` — Organization unique identifier.
  - `authority: Pubkey` — Bound signing wallet for commodity batches and custody transfers.
  - `verification_status: u8` — Platform verification status:
    - `0`: SelfRegistered
    - `1`: PendingReview
    - `2`: Verified
    - `3`: Rejected
    - `4`: Revoked
  - `is_active: bool` — Active state toggle.
  - `registered_at: i64` — Registration timestamp.
  - `updated_at: i64` — Last updated timestamp.
  - `bump: u8` — Canonical PDA bump.

---

## Instructions

| Instruction | Signers | Description |
|---|---|---|
| `initialize_platform` | Payer | Initializes the singleton `PlatformConfig` with platform admin and fee. |
| `update_platform_admin` | Current Admin | Transfers platform administration authority to a new wallet. |
| `set_platform_paused` | Admin | Toggles the emergency pause circuit breaker. |
| `register_organization` | Payer | Registers an organization PDA and binds its designated Solana signing authority. |
| `update_organization_authority` | Current Authority | Rotates the organization's bound signing authority wallet. |
| `verify_organization` | Platform Admin | Updates an organization's on-chain verification status following admin review. |
| `set_organization_active` | Admin / Authority | Toggles an organization's active/suspended status. |

---

## Toolchain & Build

- **Rust**: `1.100.1` ([`rust-toolchain.toml`](../../rust-toolchain.toml))
- **Anchor CLI**: `1.1.2` ([`toolchains/solana.env`](../../toolchains/solana.env))
- **Solana CLI**: `3.1.10` ([`toolchains/solana.env`](../../toolchains/solana.env))

### Commands
```bash
# Verify toolchain versions
bash scripts/check-chain-toolchain.sh

# Run Anchor build
anchor build

# Run tests
npm test
```

### Artifacts & Client
- **Anchor IDL**: [`idl/traceafrica.json`](idl/traceafrica.json) and exported to web frontend at `apps/web/src/lib/solana/idl/traceafrica.json`.
- **TypeScript PDA Helpers**: `apps/web/src/lib/solana/pda.ts`.
