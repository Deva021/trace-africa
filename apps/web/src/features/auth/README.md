# Auth feature

Supabase Auth for TraceAfrica (T1.3). Full documentation: [`supabase/README.md`](../../../../../supabase/README.md).

| File | Purpose |
|---|---|
| `actions.ts` | Server Actions: `signInAction`, `registerAction`, `signOutAction` |
| `server/session.ts` | `getAuthenticatedUser()` / `requireUser(returnTo)`: verified identity via `auth.getClaims()` |
| `redirect.ts` | `safeRedirectPath()`: same-origin post-login redirects only |
| `schemas.ts` | zod validation for credentials (email normalization, 8–72 character passwords) |
| `errors.ts` | Supabase error code → safe user-facing message |
| `components/` | Login/register forms, sign-out button, auth page shell |

Rules: authorize on the server with `requireUser()` plus RLS. Never trust a client-sent user id, never use `getSession()` for authorization, and never import a secret key into app code.
