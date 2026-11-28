# Organizations feature (T1.4)

Organization onboarding, the workspace switcher, invitations and Owner-only membership administration. Database objects, RPCs and error codes are documented in [`supabase/README.md`](../../../../../supabase/README.md) §3–4.

## Routes

| Route | Who | Purpose |
|---|---|---|
| `/onboarding` | any signed-in user | Create an organization (`create_organization_idempotent`); redirects to `/org/[id]?created=1` |
| `/account` | any signed-in user | Organization list with role and verification badges; empty state links to onboarding |
| `/org/[orgId]` | active members | Workspace overview: identity, your role, member counts, honest "coming later" state for traceability |
| `/org/[orgId]/members` | Owners | Invite (copy-link flow), revoke/renew invitations, change roles, suspend/reactivate/remove members |
| `/org/[orgId]/settings` | Owners | Edit name, legal name, country, registration number |
| `/invite#token=…` | invitee | Preview and explicitly accept an invitation; handles signed-out, wrong email, expired, revoked, accepted |

Everything under `/org/[orgId]` returns the same 404 for unknown organizations, non-members, suspended/removed members and insufficient roles, so tenant existence is not revealed. `app/(organization)/org/[orgId]/layout.tsx` gates all children; each page re-checks its own permission.

## Permissions (`permissions.ts`)

| Permission | Owner | Editor | Viewer |
|---|---|---|---|
| `workspace.view`, `organization.read` | ✓ | ✓ | ✓ |
| `traceability.draft.create`, `traceability.draft.edit` | ✓ | ✓ | — |
| `members.manage`, `members.invite`, `members.changeRole` | ✓ | — | — |
| `organization.editIdentity` | ✓ | — | — |

No role can verify an organization (platform admins, T1.5) or obtain Solana signing authority (bound wallet, T1.6). Unknown roles and permission names are denied.

## Server-side authorization: how to use it in new modules

- **Pages / layouts:** `await requireOrganizationPermission(orgId, "traceability.draft.create", returnTo)` → redirects signed-out users to `/login`, 404s everyone else without the permission, and returns `{ user, role }`.
- **Server Actions** (reachable by direct POST): start with `const auth = await authorizeOrganizationAction(formData.get("organizationId"), "traceability.draft.edit")`. It re-reads the session and the caller's *current* membership for *that* organization and returns `{ ok: false, error }` (typed `TypedActionError`) or `{ ok: true, user, role, organizationId, supabase }`. Then validate the input, write with `auth.supabase` (RLS still applies) and return sanitized results.
- **PostgreSQL:** write RLS policies with `private.has_org_role(organization_id, array['owner','editor']::public.organization_role[])` so the database enforces the same rule. The batch module (T2.1/T2.2) must add these policies to its own tables; only the guard itself is tested in T1.4 (`tests/organizations.test.mjs` proves a Viewer cannot pass draft-write checks).
- Never authorize from cookies, localStorage, hidden form fields or the switcher's state. The switcher only navigates.

## Other modules

- `verification-status.ts`: the single mapping from DB `organization_verification_status` to the UI `OrganizationVerificationStatus` (`unverified` → `self_registered`, `pending` → `pending_review`), plus labels.
- `schemas.ts`: Zod schemas shared by forms (instant feedback) and Server Actions (authoritative).
- `errors.ts`: RPC/RLS error code → safe message.
- `invitation-link.ts`: `/invite#token=` link building and parsing.
- `server/memberships.ts`: `listMyOrganizations()` (switcher data), `listMyActiveMemberships()`, `requireOrganizationRole()`, `requireOrganizationPermission()`, `authorizeOrganizationAction()`, `getOrganization()`.
- `actions.ts`: Server Actions for create/update organization, invite/revoke, member changes, invitation preview/accept.
