# Contributing to TraceAfrica

1. Check `docs/TEAM_BOARD.md` and the GitHub issue dependency section before claiming work.
2. Self-assign **one ready issue** and leave a claim comment so teammates see ownership.
3. Branch from up-to-date `main`, e.g. `feat/t1-2-design-foundation`.
4. Keep changes within your feature boundaries; do not duplicate the Anchor client or Supabase authorization layer.
5. Run `npm run check && npm run build` locally and submit a PR referencing the task.
6. Merge only after review and required CI checks pass. No quiet disabling of CI tests, RLS, signing rules, or lint checks.
7. Never commit credentials, private keys, seed phrases, test bank evidence with real data, or private company documents.

A task is **Done** only when its code is merged and acceptance criteria are verified. Partial work does not unlock downstream tasks.
