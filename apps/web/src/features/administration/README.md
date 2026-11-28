# Administration feature

T1.3 provides `server/platform-admin.ts` → `requirePlatformAdmin(returnTo)`, backed by `public.platform_admins` (no client can write it). Review workflows and audited decisions belong to T1.5; `/admin` stays `notFound()` until then.

Schema and policies: [`supabase/README.md`](../../../../../supabase/README.md).
