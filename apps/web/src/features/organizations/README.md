# Organizations feature

T1.3 provides the database foundation and server gate; onboarding UI, invitations and the organization switcher belong to T1.4.

- `server/memberships.ts`: `listMyActiveMemberships(userId)` and `requireOrganizationRole(orgId, roles, returnTo)` (404 for non-members).
- Create organizations only through the `create_organization` RPC. Membership writes are limited to Owners by RLS.

Schema and policies: [`supabase/README.md`](../../../../../supabase/README.md).
