# TraceAfrica Anchor program

On-chain authority for TraceAfrica organizations: which wallet signs for an organization, and the platform admin's verification and suspension decisions. Later tasks (T2.x–T3.x) add batches, transfers and payments to this same program.

- **Program ID:** `79DUA4YxWhngxsBRxsohMGELofZsmibEbhYyJAs7Rvg9` (the single source for apps is `apps/web/src/lib/solana/idl/traceafrica.json`)
- **Cluster:** Solana devnet. The deployment record is in [`deployments/devnet.json`](deployments/devnet.json); check it against the chain with `npm run chain:verify-deployment`.
- **Toolchain:** Rust 1.100.1, Solana/Agave CLI 3.1.10, Anchor 1.1.2 (`anchor-lang = "=1.1.2"`, `@anchor-lang/core` 1.1.2). Pinned in `rust-toolchain.toml`, `toolchains/solana.env` and `Anchor.toml`, and enforced by `tests/anchor-foundation.test.mjs`.

## Accounts

| Account | Seeds | Fields |
|---|---|---|
| `PlatformConfig` | `["platform_config"]` | `admin`, `pending_admin`, `fee_lamports`, `is_paused`, `created_at`, `bump` |
| `OrganizationAccount` | `["organization", org_id]` (16 raw bytes of the Supabase `organizations.id` UUID) | `org_id`, `authority`, `settlement_wallet`, `verification_status` (enum), `is_active`, `registered_at`, `updated_at`, `bump`, 32 reserved bytes |

`VerificationStatus` is a Borsh enum with the same order as Supabase: `SelfRegistered`(0) · `PendingReview`(1) · `Verified`(2) · `Rejected`(3) · `Revoked`(4).

## Instructions and who may call them

| Instruction | Signer | Rule |
|---|---|---|
| `initialize_platform(admin, fee_lamports)` | program **upgrade authority** | Checked against the program's ProgramData account, so initialization can't be front-run. `admin` can be another wallet (the platform admin's Phantom). |
| `propose_platform_admin(new)` / `accept_platform_admin` | current admin / proposed admin | Two-step handover: the new wallet must sign to accept. |
| `set_platform_paused(bool)` | admin | Blocks new registrations. |
| `register_organization(org_id, settlement?)` | the organization's **own wallet** (signs and pays) | A wallet can't be registered without its signature. Starts `SelfRegistered`, active. One account per `org_id`. |
| `set_organization_verification(status)` | admin | Records the TraceAfrica review decision on chain. |
| `set_organization_active(bool)` | admin | Suspend/reactivate. An organization can't lift its own suspension. |
| `admin_reassign_organization_authority(new, settlement?)` | admin | Recovery: a lost key, or an `org_id` registered first by the wrong wallet. |

How it fits the app: an Owner proves wallet ownership off chain (a signed challenge, verified on the server) and then registers with that same wallet. The admin checks that the on-chain authority matches the bound wallet before verifying (the admin page shows any mismatch).

## Develop and test

```bash
npm run chain:check-toolchain   # versions match the pins
npm run chain:test              # anchor build + LiteSVM tests (programs/traceafrica/tests), no validator
npm run chain:build             # anchor build + copy IDL/types into the web app
```

After any program change, run `npm run chain:build` and commit `apps/web/src/lib/solana/idl/*`. CI rebuilds the program and fails if they differ.

## Deploying (upgrade-authority holder only)

Teammates **don't** deploy. Everyone uses the deployed program ID with their own devnet wallets. Only the upgrade-authority holder deploys, after a program change is merged:

```bash
solana config set --url https://api.devnet.solana.com
solana balance                                    # ~3 SOL needed for a first deploy (faucet.solana.com)
anchor build
anchor deploy --provider.cluster devnet           # first time; later: anchor upgrade target/deploy/traceafrica.so --program-id <id> --provider.cluster devnet
npm run chain:initialize -- --admin <PLATFORM_ADMIN_WALLET>   # first time only; writes deployments/devnet.json
npm run chain:verify-deployment
```

Keep `target/deploy/traceafrica-keypair.json` (the program address key) and `~/.config/solana/id.json` (the upgrade authority) backed up outside the repo. Never commit them.
