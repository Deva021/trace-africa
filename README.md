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

**Important:** A matching `package-lock.json` must be committed before teammates use `npm ci`. If the first-run GitHub Action cannot commit it (for example, GitHub Actions has read-only permissions), the maintainer should generate it with the exact pinned Node/npm versions using `npm install --package-lock-only`, run `npm ci && npm run check && npm run build`, and commit `package-lock.json`. Never replace `npm ci` with an unreviewed dependency update when the lockfile exists.

### Shared versions

- Node.js **24.22.3** (`.nvmrc`, `.node-version`)
- npm **11.6.2** (`packageManager`, `scripts/bootstrap.sh`)
- Next.js **16.4.6**, React **19.3.1**, TypeScript **5.9.3**, Tailwind CSS **4.1.17**, Supabase SDK versions pinned exactly in `apps/web/package.json`
- Rust **1.100.1** (`rust-toolchain.toml`)
- Solana CLI **3.1.10**, Anchor **1.1.2** (target versions, `toolchains/solana.env`; actual setup and Anchor program are Task 1.6)

The committed `package-lock.json` pins transitive npm dependencies. Any dependency change must update and commit both manifest and lockfile in one reviewed PR.

### Environment variables

```bash
cp apps/web/.env.example apps/web/.env.local
```

Use your own Supabase project URL and publishable key when Task 1.3 adds authentication. Do **not** commit `.env.local`, service-role keys, wallet keypairs, seeds, private credentials, or production payment evidence. `NEXT_PUBLIC_` variables are exposed to browsers; they must never contain secrets.

### Checks

```bash
npm run verify:versions
npm run lint
npm run typecheck
npm run test
npm run build
```

## Architecture

```text
apps/web/                     Next.js App Router, three route areas
  src/app/(public)/           Landing page and later QR passports
  src/app/(organization)/     Protected organization area (currently disabled)
  src/app/(admin)/            Protected platform admin area (currently disabled)
  src/features/               Feature-first business modules
  src/components/             Reusable UI and layouts
programs/traceafrica/         Anchor Rust program (Task 1.6)
supabase/migrations/          Supabase schema (Task 1.3)
toolchains/                   Shared pinned CLI targets
scripts/                      Local setup and tool version checks
```

The organization and admin routes return 404 until genuine authenticated, tenant-isolated access is implemented. No sample custody or payment result is presented as verified. The Solana program has not yet been built or deployed.

## Team workflow

Use GitHub Issues to claim available tasks and inspect *Blocked by* dependencies. Review `docs/TEAM_BOARD.md`. Use short-lived feature branches and PRs; CI must pass before merge. Four developers own contract, frontend, Supabase, and integration work respectively.

## First milestones

1. **T1.1:** Shared repository, reproducible tooling, CI and starter web scaffold (this commit).
2. **T1.2:** Shared responsive component system and finished area layouts.
3. **T1.3:** Supabase Auth, PostgreSQL migrations, RLS, and secure storage.
4. **T1.6:** Working Anchor program, pinned Cargo.lock, Devnet deploy, signer authority.

See `docs/TEAM_BOARD.md` for the approved 3-phase, 22-task plan. No feature is considered complete until integrated tests pass.

## License

MIT. See [LICENSE](LICENSE).
