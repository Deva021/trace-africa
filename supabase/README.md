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
3. Server-only secret: add `SUPABASE_SECRET_KEY=sb_secret_…` to `apps/web/.env.local` (no `NEXT_PUBLIC_` prefix). The server needs it for exactly two operations that users must not perform directly: binding a wallet after the server has verified its Ed25519 signature, and recording on-chain state the server has read from Solana. It is used only in `apps/web/src/lib/supabase/admin.ts`, which `server-only` keeps out of browser bundles. The live security tests read the same variable (or a repo-root `.env.test.local`). Never commit it.
4. **Email confirmation is off** on the shared project (Authentication → Sign In / Providers → Email → "Confirm email" disabled), because the built-in mailer's hourly limit blocked sign-ups. `/register` therefore signs the user in immediately. Before a production launch, configure custom SMTP and turn confirmation back on; `/auth/confirm` already handles both link styles.

## 2. Authentication (implemented in T1.3)

| Route | What it does |
|---|---|
| `/register` | Email + password sign-up through `supabase.auth.signUp` in a Server Action. With email confirmation on, the user sees "check your inbox". The response is identical for existing addresses, so accounts can't be enumerated. |
| `/auth/confirm` | Confirmation link target. Accepts `token_hash`+`type` (custom template) or `code` (default PKCE template), sets session cookies, then redirects to a validated local path. |
| `/login` | `signInWithPassword` in a Server Action. Safe `?next=` redirect (same-origin paths only). |
| Sign-out | `signOutAction` revokes the current session's refresh token and clears cookies. |
| `/account` | First authenticated page: requires a verified user, lists their organizations and links to onboarding. |

**How sessions are verified.** `src/proxy.ts` (Next 16's replacement for middleware) refreshes session cookies on each request. Authorization never happens in the proxy. Pages and actions call `getAuthenticatedUser()` / `requireUser()` in `features/auth/server/session.ts`, which use `supabase.auth.getClaims()` to validate the JWT signature and expiry. Never use `getSession()` or a client-supplied user id for authorization.

Client utilities live in `apps/web/src/lib/supabase/`: `server.ts` (Server Components/Actions/Route Handlers), `client.ts` (Client Components) and `proxy.ts` (session refresh). All of them use only the publishable key, so every query runs under RLS. The app has **no** code path that uses a secret/service-role key.

## 3. Database schema

Migrations, in order: `20261128170000_identity_tenancy_foundation.sql` (T1.3), `20261128170100_organization_evidence_storage.sql` (T1.3), `20261128180000_organization_onboarding_invitations.sql` (T1.4), `20261128190000_platform_admin_verification.sql` (T1.5), `20261128200000_wallet_authority_onchain_reconciliation.sql` (T1.7), `20261129090000_commodity_source_lots_evidence.sql` (T2.1).

| Table | Purpose | Client reads | Client writes |
|---|---|---|---|
| `profiles` | One row per `auth.users` user, created by trigger | own row | own `display_name` only |
| `organizations` | Participating business; starts `unverified`/`active` | active members, platform admins | Owners: `name`, `legal_name`, `country_code`, `registration_number`. **Never** verification/lifecycle status |
| `organization_members` | user ↔ organization, role `owner`/`editor`/`viewer`, status `active`/`suspended`/`removed` | members of that org, self, platform admins | **No direct inserts** (since T1.4): rows are created only by `create_organization*` (first Owner) and `accept_organization_invitation` (invitee). Owners of *that* org change `role`/`status`. At least one active Owner is always kept; org/user ids are immutable; `removed` is terminal; one current membership per user per org |
| `organization_invitations` (T1.4) | Invitation per org + normalized email + role; SHA-256 `token_hash`, `expires_at`, `accepted_at/by`, `revoked_at/by` | Owners of that org (every column except `token_hash`) | **none**: only the invitation RPCs write. One open invitation per org/email; accepted/revoked are terminal |
| `organization_wallets` | Public Solana authority address (MVP: one active per org and cluster) | members, platform admins | **none**: written by trusted server code after signature verification (T1.6) |
| `organization_verifications` | Verification requests and review decisions | members, platform admins | Owners insert a `submitted` request (one open at a time). **No** client can set a decision |
| `platform_admins` | Explicit platform authority, with recorded reason | self, platform admins | **none**: no client role can insert/update/delete |

`public.create_organization(p_name, p_legal_name?, p_country_code?, p_registration_number?)` atomically inserts an organization (always unverified) and makes the caller its Owner. Since T1.4 the app calls `create_organization_idempotent(p_request_id, …)`, which wraps it and returns the same organization when the same user retries the same request id (double clicks, network retries). Its ledger lives in `private.organization_creation_requests`, which the Data API does not expose.

T1.4 RPCs (all `SECURITY DEFINER`, `search_path = ''`, executable by `authenticated` only, identity always from `auth.uid()`):

| RPC | Who | What |
|---|---|---|
| `create_organization_idempotent(p_request_id, p_name, …)` | any signed-in user | Create organization + first Owner, at most once per (user, request id) |
| `create_organization_invitation(p_organization_id, p_email, p_role, p_confirm_owner)` | active Owner of that org (org must be `active`) | Returns `invitation_id`, the plaintext `invitation_token` (**only time it exists**) and `invitation_expires_at` (7 days). Owner role needs `p_confirm_owner = true`. Re-inviting an email revokes its previous open invitation. Max 100 open invitations per org |
| `revoke_organization_invitation(p_invitation_id)` | active Owner of the invitation's org | Pending → revoked |
| `preview_organization_invitation(p_token)` | signed-in invitee | Status (`pending`, `expired`, `revoked`, `accepted`, `already_member`, `organization_unavailable`, `email_mismatch`, `email_unverified`, `not_found`) and, only for the addressed verified email, org name/role/expiry |
| `accept_organization_invitation(p_token)` | signed-in user whose **confirmed** `auth.users` email equals the invitation email | Atomically creates (or re-activates a suspended) membership with the invited role and marks the invitation accepted. Returns the organization id |
| `list_organization_members(p_organization_id)` | active members of that org | Members with `display_name`; Owners also see suspended members and emails, others only their own email. Non-members get no rows |

Error codes raised by these RPCs (`error.code` in supabase-js): `42501` not permitted, `22023` invalid argument, `TA001` not found, `TA002` expired, `TA003` revoked/no longer valid, `TA004` already accepted, `TA005` email mismatch, `TA006` email not verified, `TA007` already a member, `TA008` organization not active, `TA009` Owner invitation not confirmed, `TA010` self-invitation, `TA011` too many open invitations, `TA012` request conflict, `TA013` not pending. The app maps them in `features/organizations/errors.ts`.

**How RLS is enforced:**

- RLS is enabled on every table. `anon` has no privileges at all. `authenticated` has `SELECT` plus column-scoped `INSERT`/`UPDATE` grants, so privileged columns are blocked at the privilege layer (`42501`) even before policies run.
- Policies call `private.is_org_member()`, `private.has_org_role()` and `private.is_platform_admin()`. These are `SECURITY DEFINER` with `search_path = ''`, answer only about `auth.uid()`, live in a schema the Data API does not expose, and prevent RLS recursion on `organization_members`.
- Membership is checked per organization, so a role in Org A grants nothing in Org B.
- Platform-admin status comes only from `platform_admins`, never from user metadata, email or org roles.

**Provisioning a platform admin** (migration owner only, via the SQL editor, with team approval):
`insert into public.platform_admins (user_id, granted_by, grant_reason) values ('<user uuid>', '<approver uuid>', '<reason>');` Revoke by setting `revoked_at = now()`.

## 4. Organization onboarding and invitations (T1.4)

**Behavior change for later features:** clients can no longer `insert` into `organization_members` (the column grant was revoked and the old "owners add members" policy now has `with check (false)`). Code or tests that added members directly must use `create_organization_invitation` + `accept_organization_invitation` instead. Owners can still change `role`/`status` with `update`.

- **Tokens:** 32 bytes from `gen_random_bytes` (pgcrypto), base64url, 43 characters. Only `sha256(token)` is stored; clients cannot read `token_hash`. The link format is `/invite#token=…`: the fragment never reaches a server, so tokens stay out of request logs and Referer headers. Never log tokens.
- **Acceptance checks, in order:** token exists → caller's email is confirmed → caller's email equals the invitation email → not revoked → not accepted → not expired → organization active → issuing Owner is still an active Owner → caller not already an active member. The organization row and then the invitation row are locked, so concurrent acceptances, revocations and owner changes serialize; a replay gets `TA004`.
- **Former Owners:** when an Owner is demoted, suspended or removed, their open invitations are revoked by trigger.
- **Delivery:** no email service is configured. The Owner copies the link from the members page and shares it privately. The UI says no email was sent.

## 5. Commodity source lots and lot evidence (T2.1)

Migration `20261129090000_commodity_source_lots_evidence.sql`. Full field reference, API and the T2.2 contract: [`apps/web/src/features/commodities/README.md`](../apps/web/src/features/commodities/README.md).

| Table | Purpose | Client reads | Client writes |
|---|---|---|---|
| `commodities` | Global catalog: `coffee`, `mineral` (lot creation enabled), `sesame` (listed, not enabled yet); allowed units per commodity | any signed-in user | **none** (migrations only) |
| `batches` | One row per lot. T2.1 writes only `batch_kind = 'source'`, `lifecycle_status = 'draft'` | active members of the owning org | Owner/Editor of an **active** org: insert, and update content columns while `draft`. Never `organization_id`, `commodity_code`, `batch_kind`, `lifecycle_status`, `created_by`. No delete |
| `batch_source_declarations` | Optional organization-declared sources (farm, cooperative, washing station, mine, mining site, supplier, …) | members of the org | Owner/Editor while the lot is `draft` |
| `evidence_documents` | Metadata for one private file: type, sanitized filename, MIME, size, SHA-256, uploader | members of the org | Owner/Editor insert/delete while `draft`; **no update** |

- **Quantities:** `numeric(15,6)` with value > 0 and < 10⁹, in a controlled mass unit (`kg`, `g`, `t`, `lb`, `ct`) that the commodity allows. Units are never converted. RPCs take the quantity as a decimal **string**, so no floating point is involved.
- **Details:** `batches.details` (JSONB) is checked on **every** write path by trigger `private.validate_batch` → `private.commodity_details_error`. Unknown keys, a payload for the wrong category, missing required fields or bad types fail with `TA105`.
- **Ownership:** cross-organization references are impossible by construction. Composite FKs `(batch_id, organization_id)` tie sources and evidence to their lot's organization, and `(source_declaration_id, batch_id)` ties evidence to the same lot's source.
- **Writes:** `create_source_lot(...)` (idempotent per `p_request_id`) and `update_source_lot(...)` (optimistic concurrency via `p_expected_updated_at`) are **SECURITY INVOKER**, so they run under the caller's grants and RLS. They exist to make lot + sources atomic. Removing a declared source is a separate RLS-checked `delete`.
- **Locking:** content can change only while `lifecycle_status = 'draft'`. This is enforced by RLS and, for every role including `service_role`, by trigger (`TA106`). Status transitions belong to T2.2.
- **Bucket `lot-evidence`:** private, 10 MiB, PDF/JPEG/PNG/WebP. Object names must be exactly `<org uuid>/<lot uuid>/<uuid>.<pdf|jpg|png|webp>`.
  - Read: active members of that organization, Viewers included.
  - Upload/delete: Owner/Editor while the lot is a draft.
  - Overwrite: nobody (no update policy).
  - A metadata row is accepted only if its file exists at its own path, with matching size and type when Storage recorded them (`TA107`/`TA108`).
- **Provenance:** every origin, grade, assay, license and source field is an organization **declaration**. Nothing in T2.1 verifies them or records on-chain state.

## 6. Private evidence storage

Bucket `organization-evidence`: private, 10 MiB limit, PDF/JPEG/PNG/WebP only.
Object path: `<organization_id>/verification/<file name>`.

| Action | Allowed for |
|---|---|
| read / download / signed URL | active Owner or Editor of that organization; active platform admin |
| upload | active Owner or Editor, only under `<their org id>/verification/` |
| update / overwrite | nobody (evidence is immutable; upload a new file) |
| delete | active Owner of that organization |

The path is checked against the caller's real membership in RLS on `storage.objects`; the path alone grants nothing. There are no public URLs. T1.5 reviewers create short-lived signed URLs server-side from an authenticated platform-admin session.

## 7. Creating a migration

```bash
supabase migration new short_description      # creates supabase/migrations/<timestamp>_short_description.sql
```

Write additive SQL. Enable RLS on every new table, use `set search_path = ''` on `SECURITY DEFINER` functions, and grant nothing to `anon`. `npm run test` statically enforces these rules on every migration. Destructive statements fail the check unless the file contains `-- approved-destructive: <issue/approver>`. Commit the migration with the code that uses it and get it reviewed in the PR. **Do not apply it yourself.**

## 8. Applying migrations (migration owner only)

> **How this team applies migrations:** the migration owner pastes each file, **in filename order**, into the Dashboard **SQL Editor** and runs it once. This bypasses the CLI's migration history, so `supabase migration list` shows nothing applied and **`supabase db push` must not be used** (it would re-run everything and fail). To see what is live, check for the objects themselves.
>
> **Status (2026-11-29):** `170000`–`200000` and `20261129090000` are live. Pending, in this order:
> 1. `20261129120000_wallet_binding_hardening.sql`: fixes wallet binding (T1.7). The app's wallet binding and on-chain sync need this file applied **and** `SUPABASE_SECRET_KEY` set.
> 2. `20261129121000_verification_evidence_hardening.sql`: fixes verification requests and evidence (T1.3/T1.5).
>
> Both files were validated end-to-end on a disposable Postgres 17 with all earlier migrations. If a statement fails in the SQL editor, stop and report it; don't re-run a partially applied file.

The CLI workflow below remains valid if the team ever switches to `db push` (after recording the manually applied files with `supabase migration repair --status applied <versions> --linked`).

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

## 9. Types

`apps/web/src/lib/supabase/database.types.ts` is generated by the Supabase CLI. `npm run db:types` regenerates it from the linked hosted project after migrations are applied. All Supabase clients are typed with it. If its header says "pending migrations", it was generated from the migration files on a disposable database and has not yet been checked against the hosted schema.

## 10. Security tests

| Command | What runs | Needs |
|---|---|---|
| `npm run test` (and CI) | Auth helper unit tests; static migration guards (RLS on every table, no destructive SQL, `search_path` on definer functions, no anon grants, private buckets); T2.1 commodity validation, catalog-vs-SQL sync, evidence type sniffing and path rules (`tests/commodities.test.mjs`) | nothing |
| `npm run test:supabase` | **Live** tests against the shared project: registration, invalid credentials, sign-in, refresh, sign-out revocation, anonymous denial, cross-tenant isolation, role escalation, admin self-assignment, wallet tampering, evidence isolation; T1.4 (`organizations.integration.test.mjs`): organization creation and duplicate submission, invitations (Editor/Viewer/Owner confirmation), wrong email, expiry, revocation, replay (also concurrent), non-Owner denial, last-Owner protection, cross-tenant management, suspension/removal, member-list privacy, switcher query; T2.1 (`source-lots.integration.test.mjs`): coffee/mineral creation, idempotent retries, invalid category/details/quantity/unit/source rejection, Owner/Editor writes, Viewer read-only, cross-tenant read/write/reassignment denial, anonymous denial, suspended/removed members, evidence upload/download/signed URLs, cross-organization and anonymous evidence denial, invalid paths and types, missing/mismatched files, no overwrites | `apps/web/.env.local` and `.env.test.local`, **and** all migrations applied to the project |

The live tests create uniquely named users and organizations (`t13-<run id>-…@example.com`), assert everything through **non-privileged publishable-key clients**, and delete only what that run created. The secret key is used only to create, confirm and delete fixture users, seed rows clients cannot write (a wallet and a temporary admin grant), and clean up. If credentials are missing, the tests fail with `BLOCKED`; they never pass silently.

They are not in CI yet because CI has no credentials for the shared project. To add them, the repository owner stores the URL, publishable key and secret key as GitHub Actions secrets and runs `npm run test:supabase` only on `push` to `main` and on same-repo PRs (never on forks).

## 11. Integration points for later tasks

- **T2.2 (finalization / registration):** the source-lot data contract, stable ids and the reserved lifecycle values are documented in `apps/web/src/features/commodities/README.md` under "Contract for T2.2". Add status transitions through a new audited RPC; do not open `lifecycle_status` to client column grants.

- **T1.4 (implemented):** see section 4 and `apps/web/src/features/organizations/README.md`. Gate organization pages with `requireOrganizationPermission(orgId, permission, returnTo)` and Server Actions with `authorizeOrganizationAction(orgId, permission)`; the permission matrix is `features/organizations/permissions.ts`.
- **T1.5 (admin):** organization verification status is shown through `toOrganizationVerificationStatus()` (`unverified` → "Self-registered", `pending` → "Verification pending", …); keep using the database enum and that one mapping. A platform suspension (`lifecycle_status <> 'active'`) already blocks new invitations and acceptances. Gate `/admin` with `requirePlatformAdmin()` in `features/administration/server/platform-admin.ts`. Platform admins can already read all organizations, verification requests and evidence. Approve/reject must be a new, audited server-side path (for example a `SECURITY DEFINER` RPC that checks `private.is_platform_admin()`, records `reviewed_by`, `reviewed_at` and `review_reason`, and updates `organizations.verification_status`/`verified_at`).
- **T1.6 (wallets):** no organization role grants signing authority (`permissions.ts` has no wallet permission); only Owners should be allowed to start wallet binding, using `authorizeOrganizationAction(orgId, "organization.editIdentity")` or a new Owner-only permission. After the server verifies a signed one-time challenge, write `organization_wallets` from trusted server code (`authority_status = 'active'` requires `verified_at` and `activated_at`). Supabase login alone never grants signing authority.
