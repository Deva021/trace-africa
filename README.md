# TraceAfrica — Team Development Foundation

[![CI](https://github.com/Deva021/trace-africa/actions/workflows/ci.yml/badge.svg)](https://github.com/Deva021/trace-africa/actions/workflows/ci.yml)

**Open-source, multi-tenant product traceability for African exports.** Next.js + Supabase + Solana/Anchor (Devnet). Hackathon MVP: source lots, two-input transformation, two-party custody, fixed-term sales with Devnet SOL payment or platform-attested bank payment, and public QR passports verified against Solana. See [Hackathon MVP](#hackathon-mvp-what-actually-works) for what is real, what is simulated, and known limitations.

## First-time setup (Ubuntu/Linux)

1. Install [nvm](https://github.com/nvm-sh/nvm) once (the project does not use a browser-based installer).
2. Install Git and the prerequisite build tools as needed.
3. Clone and bootstrap:

```bash
git clone https://github.com/Deva021/trace-africa.git
cd trace-africa
bash scripts/bootstrap.sh
npm run dev
```

Open **http://localhost:3000**. Health check: **http://localhost:3000/api/health**.

### Shared versions

- Node.js **24.22.3** (`.nvmrc`, `.node-version`)
- npm **11.6.2** (`packageManager`, `scripts/bootstrap.sh`)
- Next.js **16.4.6**, React **19.3.1**, TypeScript **5.9.3**, Tailwind CSS **4.1.17**, Supabase SDK versions pinned exactly in `apps/web/package.json`
- Rust **1.100.1** (`rust-toolchain.toml`)
- Solana/Agave CLI **3.1.10**, Anchor **1.1.2** (`toolchains/solana.env`, `Anchor.toml`); `anchor-lang = "=1.1.2"`, `@anchor-lang/core` **1.1.2**, `@solana/web3.js` **1.99.0**

The committed `package-lock.json` pins transitive npm dependencies. Any dependency change must update and commit both manifest and lockfile in one reviewed PR.

### Environment variables

```bash
cp apps/web/.env.example apps/web/.env.local
```

Fill in the **shared team Supabase project** URL and publishable key (there is no local Supabase). See [`supabase/README.md`](supabase/README.md) for setup, schema, RLS, storage, the migration workflow and the live security tests (`npm run test:supabase`). Public pages work without these values; sign-in pages show a configuration notice instead.

Do **not** commit `.env.local`, `.env.test.local`, service-role/secret keys, wallet keypairs, seeds, private credentials, or production payment evidence. `NEXT_PUBLIC_` variables are exposed to browsers; they must never contain secrets.

### Checks

```bash
npm run verify:versions
npm run lint
npm run typecheck
npm run test
npm run test:supabase   # Live Auth, RLS & Storage tests (requires apps/web/.env.local + .env.test.local)
npm run build
```

## Architecture

```text
apps/web/                     Next.js App Router, three route areas
  src/app/(public)/           Landing page and later QR passports
  src/app/(auth)/             Login (/login), registration (/register) and invitation links (/invite)
  src/app/auth/confirm/       Email confirmation callback (/auth/confirm)
  src/app/(organization)/     Authenticated area: /account, /onboarding, /org/[orgId] (overview, members, settings)
  src/app/(admin)/            Protected platform admin area (disabled until T1.5)
  src/features/               Feature-first business modules (auth, organizations, administration)
  src/components/             Reusable UI and layouts
  src/lib/supabase/           Typed Supabase clients (server, browser, proxy) and generated DB types
  src/proxy.ts                Session refresh (Next 16 proxy); not an authorization layer
programs/traceafrica/         Anchor Rust program (Task 1.6)
supabase/migrations/          Version-controlled schema, RLS and storage policies
tests/                        Offline auth/migration/org checks and live Supabase RLS/auth/org tests
toolchains/                   Shared pinned CLI targets
scripts/                      Local setup and tool version checks
```

### Completed in T1.3 & T1.4 (Identity, Tenancy, Onboarding & Memberships)

- **Authentication & Session Management (T1.3):** Next.js 16 SSR cookie proxy (`src/proxy.ts`), `/register`, `/login`, `/auth/confirm`, sign-out Server Actions, JWT verification via `supabase.auth.getClaims()` (`requireUser()`), and safe `?next=` redirects.
- **Multi-Tenant Schema & Row Level Security (T1.3):** Versioned migrations for `profiles`, `organizations`, `organization_members`, `organization_wallets`, `organization_verifications`, and `platform_admins`, last-Owner protection trigger, and non-recursive `private.*` authorization helpers (`requireOrganizationRole()`, `requirePlatformAdmin()`).
- **Private Evidence Storage (T1.3):** `organization-evidence` private bucket (10 MiB limit, PDF/JPEG/PNG/WebP) with membership-enforced RLS on `<organization_id>/verification/<file>`.
- **Organization Onboarding, Invitations & Role Switching (T1.4):**
  - Idempotent organization creation (`create_organization_idempotent` RPC and `/onboarding`), hashed single-use email invitations (`organization_invitations` table, `/invite` acceptance flow, expiry and revocation), and terminal membership removal.
  - Database-backed `OrganizationSwitcher` in `OrganizationShell` across `/account`, `/onboarding`, `/org/[orgId]`, `/org/[orgId]/members`, and `/org/[orgId]/settings`.
  - Role-based permission matrix (`Owner`, `Editor`, `Viewer`) enforced by server guards and Server Actions.
- **Security & Isolation Tests:** Static SQL migration guards, auth unit tests, and organization permission/schema tests (`npm run test`) plus live multi-tenant isolation, invitation lifecycle, privilege-escalation, and storage access tests (`npm run test:supabase`).

## Solana program (devnet)

One Anchor program, deployed once to devnet and shared by the whole team: **`79DUA4YxWhngxsBRxsohMGELofZsmibEbhYyJAs7Rvg9`** ([Explorer](https://explorer.solana.com/address/79DUA4YxWhngxsBRxsohMGELofZsmibEbhYyJAs7Rvg9?cluster=devnet)). Its deployment record is in `programs/traceafrica/deployments/devnet.json`; anyone can check it against the chain with `npm run chain:verify-deployment`.

- **Using it (everyone):** you don't deploy anything. Install Phantom, switch it to **Devnet**, and get test SOL from faucet.solana.com. Organization Owners bind and register their wallet in **Organization profile → Solana signing wallet**; the platform admin records decisions on the admin organization page.
- **Changing it (program developers):** `npm run chain:test` (build + LiteSVM tests, no validator) and `npm run chain:build` (also syncs the IDL into the web app). CI rebuilds the program, runs its tests and rejects a stale IDL.
- **Deploying it (upgrade-authority holder only):** see [`programs/traceafrica/README.md`](programs/traceafrica/README.md).

The web app reads the program ID only from the generated IDL (`apps/web/src/lib/solana/config.ts`). Never hard-code it.

## Hackathon MVP: what actually works

Journey: **organization registration → platform verification → source lot → Solana registration → 2-to-1 transformation → custody transfer → sale → payment → buyer acceptance → public QR passport.**

Supabase stores detailed records and private evidence; the Anchor program stores the commitments and **enforces** signer, lifecycle, custody and payment rules. The server only mirrors state into Supabase after re-reading the on-chain account, and every sync is idempotent (re-run "Sync from chain" after any interruption; nothing is sent twice).

**Guided UX.** Each organization's **Overview** shows a *Get started* checklist (connect wallet → register on Solana → get verified → record a lot → publish → sell) and a *Needs your attention* list (offers to accept, lots to ship, pay or receive). Every sale is one card with a progress bar and a single next-step button; lots reserved by a sale are never offered for a conflicting action.

| Area | Where in the app | On-chain instruction(s) |
| --- | --- | --- |
| Source lot registration (T2.2) | Source Lots → lot → *Publish to Solana Devnet* | `register_batch` |
| Two-input transformation (T2.3) | **Transform (2-to-1)** | `transform_batches` (consumes both inputs + registers output with both parents atomically) |
| Lifecycle & corrections (T2.4) | lot → `/corrections` | published rows immutable/undeletable (DB triggers); append-only versioned corrections; descendants flagged |
| Two-party custody (T2.5) | **Custody Transfers** | `initiate_transfer` → `accept_transfer` (receiver signs) / `cancel_transfer` (reject or cancel) |
| Commercial sale (T2.6) | **Sales & Payments** | `create_sale` (both orgs verified, lot reserved), `accept_sale` (buyer signs exact price + terms hash), `cancel_sale` |
| SOL payment (T3.1) | Sales & Payments → **Pay & receive lot** | `pay_sale_sol` + `accept_transfer` in **one transaction** signed by the buyer (delivery versus payment): the exact lamports reach the seller and custody moves together, or nothing happens |
| Bank payment (T3.2/T3.3) | Sales & Payments (buyer) → **Admin → Bank & Fee Review** | `attest_bank_payment` by the platform admin wallet, binding terms hash + review decision hash |
| Payment-gated custody (T3.4) | sale-linked transfer | `accept_transfer` fails with `SaleNotPaid` until the sale is paid |
| Public passport (T3.5) | `/p/<lotId>` + QR | read-only: recomputes each lot's SHA-256 from published data and compares with the BatchAccount on Solana |
| Supply-chain audits (T3.6) | **Supply-chain Audits** (`/org/<orgId>/audits`) | deterministic rule-based (no LLM), read-only cryptographic, mass-balance, lineage, and provenance verification with record citations |

**Program:** `79DUA4YxWhngxsBRxsohMGELofZsmibEbhYyJAs7Rvg9` (Devnet, upgraded 2026-11-29, [upgrade tx](https://explorer.solana.com/tx/64q8Qf4FFSBnnFwoPg1UmiyZ8vBWWqzg2ra8cHGuebGiHB3zy1dGooCtix3fwVkBvpPETH1xmvb1BfTd2CMp3iUY?cluster=devnet)).

**Devnet evidence** (`node scripts/devnet-flow-smoke.mjs`, throwaway test organizations):
[transform 2→1](https://explorer.solana.com/tx/32ysV3XjJHg451B4xAPGaktRsvBm3jWWVhgSftNqYZ8a3wQWUiymEXARRFjmVzLkEuggEpEzxHN714kkGFUy3Dap?cluster=devnet) ·
[initiate transfer](https://explorer.solana.com/tx/3nRWrtidDYoh6q1nv6cS6cPmuWemSNdrKfshb8Wa2hTztdfHwTxT79cks8U3tLAiwaz9eyPTA2hwy9V2k5JmDqGe?cluster=devnet) ·
[receiver accepts](https://explorer.solana.com/tx/4uZwYS9zwSukZKYiF9YZa9KRW2pbNzrP93RUyvd384Kd1n8HVw6aT52UzVeRoyj1hXjKrxnp1yzWnZ318HXttPa8?cluster=devnet).
The same run shows duplicate-input, wrong-wallet, consumed-input and duplicate-transfer attempts rejected by the program. Sale, SOL payment, bank attestation and payment-gated custody are covered by LiteSVM tests (`programs/traceafrica/tests/flows.rs`); run them on Devnet through the UI with two verified organizations.

### Demo script (under 3 minutes) — *plan only; no video has been recorded yet*

1. (0:00) Org A (verified, Phantom bound) shows two published coffee lots on **Transform**; selects both, signs → explorer link, both inputs *consumed*.
2. (0:40) Open the output's passport `/p/<id>`: QR, both parent origins, "Record hash verified on Solana".
3. (1:05) **Custody Transfers**: A transfers the output to Org B. Show A still custodian; switch Phantom to B, *Accept custody*.
4. (1:35) **Sales**: each sale is one card with a progress bar and one button for whoever must act. B clicks *Send offer* (0.1 SOL) to A; A clicks *Accept offer*; B clicks *Ship lot*; A clicks *Pay & receive lot*: one signature pays B and takes custody atomically. (Custody Transfers → *Accept custody* on a sale-linked lot before payment is rejected on chain with `SaleNotPaid`.)
5. (2:30) Passport again: custody history with transaction links. Close on the simulated-bank disclosure.

### Limitations (disclosed)

- **Bank flow is a simulation.** No bank is connected. The verification fee is confirmed with an admin button labelled *Confirm fee (SIMULATED)* and stored as `confirmed_simulated`. The on-chain attestation is real, but it attests a simulated review.
- Prices are in **Devnet SOL** only; no fiat conversion.
- Public passports show organization *declarations*. A verified hash proves the record has not changed since registration, not that the declaration is true. Evidence files stay private (only their count and committed SHA-256 are used).
- Corrections are off-chain, append-only versions. The original on-chain commitment is never replaced.
- The custodian organization sees a received lot's basic row, lineage, traceability events, and the public passport, but not the originator's private sources or evidence.
- `qrcode@1.5.4` is now a direct dependency of `apps/web`. It was already in the lockfile as a transitive dependency.

## Team workflow

Use GitHub Issues to claim available tasks and inspect *Blocked by* dependencies. Review `docs/TEAM_BOARD.md`. Use short-lived feature branches and PRs; CI must pass before merge. Four developers own contract, frontend, Supabase, and integration work respectively.

## First milestones

1. **T1.1:** Shared repository, reproducible tooling, CI and starter web scaffold (done).
2. **T1.2:** Shared responsive component system and finished area layouts (done).
3. **T1.3:** Supabase Auth, PostgreSQL migrations, RLS, and secure storage (done).
4. **T1.4:** Organization onboarding, memberships, invitations, and role switching (done).
5. **T1.6:** Working Anchor program, pinned Cargo.lock, Devnet deploy, signer authority.

See `docs/TEAM_BOARD.md` for the approved 3-phase, 22-task plan. No feature is considered complete until integrated tests pass.

## License

MIT. See [LICENSE](LICENSE).
