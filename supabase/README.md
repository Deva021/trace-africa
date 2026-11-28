# TraceAfrica Supabase

TraceAfrica uses **one shared hosted Supabase project** for the whole team. There is no local Supabase, no Docker requirement and no per-developer project. Everything that changes the database lives in `supabase/migrations/` and is reviewed like code.

> **Shared-database rules:** never reset the remote database, never drop tables or data without explicit team approval, never edit schema in the Dashboard without a migration, never touch another developer's test data, and only the designated migration owner applies migrations, one person at a time.

## 1. Configure your machine

1. Ask the team for access to the shared Supabase project (Dashboard → Project Settings → API Keys).
2. Copy `apps/web/.env.example` to `apps/web/.env.local` and fill in:

   | Variable | Value | Secret? |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` | No |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the **publishable** key (`sb_publishable_…`) | No; it is shipped to browsers and protected by RLS |

   The app refuses a key starting with `sb_secret_` in this variable.
3. Only if you run the live security tests: create `.env.test.local` at the **repo root** containing `SUPABASE_SECRET_KEY=sb_secret_…`. It is git-ignored. Never put it in `apps/web/.env.local`, never prefix it with `NEXT_PUBLIC_`, and never commit it.
4. In the Dashboard (one-time, project owner): **Authentication → URL Configuration** must list `http://localhost:3000/**` (and the deployed URL) under Redirect URLs, so confirmation emails can return to `/auth/confirm`.

## 2. Authentication (implemented in T1.3)

| Route | What it does |
|---|---|
| `/register` | Email + password sign-up through `supabase.auth.signUp` in a Server Action. With email confirmation on, the user sees "check your inbox". The response is identical for existing addresses, so accounts can't be enumerated. |
| `/auth/confirm` | Confirmation link target. Accepts `token_hash`+`type` (custom template) or `code` (default PKCE template), sets session cookies, then redirects to a validated local path. |
| `/login` | `signInWithPassword` in a Server Action. Safe `?next=` redirect (same-origin paths only). |
| Sign-out | `signOutAction` revokes the current session's refresh token and clears cookies. |
| `/account` | First authenticated page: requires a verified user and lists their memberships (read through RLS). |

**How sessions are verified.** `src/proxy.ts` (Next 16's replacement for middleware) refreshes session cookies on each request. Authorization never happens in the proxy. Pages and actions call `getAuthenticatedUser()` / `requireUser()` in `features/auth/server/session.ts`, which use `supabase.auth.getClaims()` to validate the JWT signature and expiry. Never use `getSession()` or a client-supplied user id for authorization.

Client utilities live in `apps/web/src/lib/supabase/`: `server.ts` (Server Components/Actions/Route Handlers), `client.ts` (Client Components) and `proxy.ts` (session refresh). All of them use only the publishable key, so every query runs under RLS. The app has **no** code path that uses a secret/service-role key.

## 3. Database schema

Migrations: `20261128170000_identity_tenancy_foundation.sql`, `20261128170100_organization_evidence_storage.sql`.

| Table | Purpose | Client reads | Client writes |
|---|---|---|---|
| `profiles` | One row per `auth.users` user, created by trigger | own row | own `display_name` only |
| `organizations` | Participating business; starts `unverified`/`active` | active members, platform admins | Owners: `name`, `legal_name`, `country_code`, `registration_number`. **Never** verification/lifecycle status |
| `organization_members` | user ↔ organization, role `owner`/`editor`/`viewer`, status `active`/`suspended`/`removed` | members of that org, self, platform admins | Owners of *that* org add members and change `role`/`status`. At least one active Owner is always kept; org/user ids are immutable; one current membership per user per org |
| `organization_wallets` | Public Solana authority address (MVP: one active per org and cluster) | members, platform admins | **none**: written by trusted server code after signature verification (T1.6) |
| `organization_verifications` | Verification requests and review decisions | members, platform admins | Owners insert a `submitted` request (one open at a time). **No** client can set a decision |
| `platform_admins` | Explicit platform authority, with recorded reason | self, platform admins | **none**: no client role can insert/update/delete |

`public.create_organization(p_name, p_legal_name?, p_country_code?, p_registration_number?)` is the only way a client creates an organization. It atomically inserts the organization (always unverified) and makes the caller its Owner.

**How RLS is enforced:**

- RLS is enabled on every table. `anon` has no privileges at all. `authenticated` has `SELECT` plus column-scoped `INSERT`/`UPDATE` grants, so privileged columns are blocked at the privilege layer (`42501`) even before policies run.
- Policies call `private.is_org_member()`, `private.has_org_role()` and `private.is_platform_admin()`. These are `SECURITY DEFINER` with `search_path = ''`, answer only about `auth.uid()`, live in a schema the Data API does not expose, and prevent RLS recursion on `organization_members`.
- Membership is checked per organization, so a role in Org A grants nothing in Org B.
- Platform-admin status comes only from `platform_admins`, never from user metadata, email or org roles.

**Provisioning a platform admin** (migration owner only, via the SQL editor, with team approval):
`insert into public.platform_admins (user_id, granted_by, grant_reason) values ('<user uuid>', '<approver uuid>', '<reason>');` Revoke by setting `revoked_at = now()`.

## 4. Private evidence storage

Bucket `organization-evidence`: private, 10 MiB limit, PDF/JPEG/PNG/WebP only.
Object path: `<organization_id>/verification/<file name>`.

| Action | Allowed for |
|---|---|
| read / download / signed URL | active Owner or Editor of that organization; active platform admin |
| upload | active Owner or Editor, only under `<their org id>/verification/` |
| update / overwrite | nobody (evidence is immutable; upload a new file) |
| delete | active Owner of that organization |

The path is checked against the caller's real membership in RLS on `storage.objects`; the path alone grants nothing. There are no public URLs. T1.5 reviewers create short-lived signed URLs server-side from an authenticated platform-admin session.

## 5. Creating a migration

```bash
supabase migration new short_description      # creates supabase/migrations/<timestamp>_short_description.sql
```

Write additive SQL. Enable RLS on every new table, use `set search_path = ''` on `SECURITY DEFINER` functions, and grant nothing to `anon`. `npm run test` statically enforces these rules on every migration. Destructive statements fail the check unless the file contains `-- approved-destructive: <issue/approver>`. Commit the migration with the code that uses it and get it reviewed in the PR. **Do not apply it yourself.**

## 6. Applying migrations (migration owner only)

Requires the Supabase CLI (`supabase --version`; currently tested with 2.117) and access to the project.

```bash
supabase link --project-ref <project-ref>        # once per machine; check the ref is the TraceAfrica project
supabase migration list --linked                 # compare local vs remote history
supabase db push --linked --dry-run              # show exactly what would be applied
# post the dry-run output in the PR / team chat and get explicit approval, then:
supabase db push --linked
supabase migration list --linked                 # confirm local and remote match
npm run db:types                                 # regenerate types from the real schema; commit the result
```

Never use `supabase db reset --linked`, `db push --include-all` or `migration repair` without team agreement.

## 7. Types

`apps/web/src/lib/supabase/database.types.ts` is generated by the Supabase CLI. `npm run db:types` regenerates it from the linked hosted project after migrations are applied. All Supabase clients are typed with it. If its header says "pending migrations", it was generated from the migration files on a disposable database and has not yet been checked against the hosted schema.

## 8. Security tests

| Command | What runs | Needs |
|---|---|---|
| `npm run test` (and CI) | Auth helper unit tests; static migration guards (RLS on every table, no destructive SQL, `search_path` on definer functions, no anon grants, private buckets) | nothing |
| `npm run test:supabase` | **Live** tests against the shared project: registration, invalid credentials, sign-in, refresh, sign-out revocation, anonymous denial, cross-tenant isolation, role escalation, admin self-assignment, wallet tampering, evidence isolation | `apps/web/.env.local` and `.env.test.local` |

The live tests create uniquely named users and organizations (`t13-<run id>-…@example.com`), assert everything through **non-privileged publishable-key clients**, and delete only what that run created. The secret key is used only to create, confirm and delete fixture users, seed rows clients cannot write (a wallet and a temporary admin grant), and clean up. If credentials are missing, the tests fail with `BLOCKED`; they never pass silently.

They are not in CI yet because CI has no credentials for the shared project. To add them, the repository owner stores the URL, publishable key and secret key as GitHub Actions secrets and runs `npm run test:supabase` only on `push` to `main` and on same-repo PRs (never on forks).

## 9. Integration points for later tasks

- **T1.4 (onboarding):** call `supabase.rpc("create_organization", …)`. Add members with an Owner session through `organization_members` inserts (the policy limits this to Owners). Use `requireOrganizationRole(orgId, roles, returnTo)` in `features/organizations/server/memberships.ts` to gate `/org/[orgId]`. Invitations by email, an organization switcher, and member display names (a co-member `profiles` read policy) are still to be built.
- **T1.5 (admin):** gate `/admin` with `requirePlatformAdmin()` in `features/administration/server/platform-admin.ts`. Platform admins can already read all organizations, verification requests and evidence. Approve/reject must be a new, audited server-side path (for example a `SECURITY DEFINER` RPC that checks `private.is_platform_admin()`, records `reviewed_by`, `reviewed_at` and `review_reason`, and updates `organizations.verification_status`/`verified_at`).
- **T1.6 (wallets):** after the server verifies a signed one-time challenge, write `organization_wallets` from trusted server code (`authority_status = 'active'` requires `verified_at` and `activated_at`). Supabase login alone never grants signing authority.
