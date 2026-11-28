# TraceAfrica Supabase

Task 1.3 will initialize the Supabase project here and add authentication, PostgreSQL migrations, Row Level Security policies and secure storage. This foundation commit only reserves the folder layout; no schema, policy or linked Supabase project exists yet.

```text
supabase/
  migrations/   Timestamped SQL migrations, applied in order (Task 1.3)
```

Never commit service-role keys, database passwords, access tokens or `.env` files here. Frontend variables belong in `apps/web/.env.local` (see `apps/web/.env.example`).
