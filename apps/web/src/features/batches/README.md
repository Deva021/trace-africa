# Batches feature

Source lots (T2.1) are stored in `public.batches` with `batch_kind = 'source'` and are implemented in the [`commodities` feature](../commodities/README.md), including the data contract for T2.2.

T2.2 (finalization and on-chain registration) and T2.3 (derived lots from two inputs) extend the same table and should add their code here. Implement only against the frozen TraceAfrica contracts; do not bypass server authorization, Supabase RLS, or Anchor checks.
