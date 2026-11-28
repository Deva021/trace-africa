# TraceAfrica — Team Development Foundation

[![CI](https://github.com/Deva021/trace-africa/actions/workflows/ci.yml/badge.svg)](https://github.com/Deva021/trace-africa/actions/workflows/ci.yml)

**Open-source, multi-tenant product traceability for African exports.** Next.js + Supabase + Solana/Anchor. This repository starts from the approved TraceAfrica architecture and is intentionally a *foundation*, not a working traceability or payment product.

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
