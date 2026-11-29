-- T3.6 / T3.7 — Hardening for custody lineage/events RLS, multi-operation chain tracking,
-- and read-only AI supply-chain audits.
--
-- Forward-only. Depends on 20261129150000 (T2.3 – T3.3).
-- approved-destructive: widens chain_operations.operation_type check constraint only (drop + immediate re-add, no data touched); migration approved by deployment owner 2026-11-29

-- ---------------------------------------------------------------------------
-- 1. chain_operations: allow transformation, custody, sale, and payment operation types
-- ---------------------------------------------------------------------------
alter table public.chain_operations drop constraint if exists chain_operations_operation_type_check;
alter table public.chain_operations add constraint chain_operations_operation_type_check check (
  operation_type in (
    'register_batch',
    'transform_batches',
    'initiate_transfer',
    'accept_transfer',
    'cancel_transfer',
    'create_sale',
    'accept_sale',
    'cancel_sale',
    'pay_sale_sol',
    'attest_bank_payment'
  )
);

-- ---------------------------------------------------------------------------
-- 2. Custodian & counterparty read visibility for batch_lineage and traceability_events
-- ---------------------------------------------------------------------------
-- Custodians, incoming transfer recipients, and sale parties of a transformed lot can
-- read its parent lineage rows (needed for dashboard lineage & audit checks).
create policy "batch_lineage: custodians and counterparties read"
  on public.batch_lineage for select to authenticated
  using (
    exists (
      select 1 from public.batches b
      where b.id = batch_lineage.child_batch_id
        and (
          private.is_org_member(b.organization_id)
          or (b.custodian_organization_id is not null and private.is_org_member(b.custodian_organization_id))
        )
    )
    or exists (
      select 1 from public.custody_transfers t
      where t.batch_id = batch_lineage.child_batch_id
        and (private.is_org_member(t.from_organization_id) or private.is_org_member(t.to_organization_id))
    )
    or exists (
      select 1 from public.sales s
      where s.batch_id = batch_lineage.child_batch_id
        and (private.is_org_member(s.seller_organization_id) or private.is_org_member(s.buyer_organization_id))
    )
  );

-- Current custodians and transfer/sale parties can also read the lot's provenance event log.
create policy "traceability_events: custodians and counterparties read"
  on public.traceability_events for select to authenticated
  using (
    exists (
      select 1 from public.batches b
      where b.id = traceability_events.batch_id
        and b.custodian_organization_id is not null
        and private.is_org_member(b.custodian_organization_id)
    )
    or exists (
      select 1 from public.custody_transfers t
      where t.batch_id = traceability_events.batch_id
        and (private.is_org_member(t.from_organization_id) or private.is_org_member(t.to_organization_id))
    )
    or exists (
      select 1 from public.sales s
      where s.batch_id = traceability_events.batch_id
        and (private.is_org_member(s.seller_organization_id) or private.is_org_member(s.buyer_organization_id))
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Read-only AI supply-chain audits (T3.6)
-- ---------------------------------------------------------------------------
create table public.supply_chain_audits (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  batch_id uuid not null references public.batches (id) on delete cascade,
  trigger_mode text not null check (trigger_mode in ('automatic', 'manual')),
  verdict text not null check (verdict in ('pass', 'warn', 'fail')),
  score smallint not null check (score between 0 and 100),
  summary text not null check (char_length(btrim(summary)) between 5 and 2000),
  findings jsonb not null default '[]'::jsonb check (jsonb_typeof(findings) = 'array'),
  record_hash text check (record_hash is null or record_hash ~ '^[0-9a-f]{64}$'),
  onchain_verified boolean not null default false,
  requested_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index supply_chain_audits_org_idx on public.supply_chain_audits (organization_id, created_at desc);
create index supply_chain_audits_batch_idx on public.supply_chain_audits (batch_id, created_at desc);

create trigger supply_chain_audits_immutable
  before update or delete on public.supply_chain_audits
  for each row execute function private.forbid_traceability_event_mutation();

revoke all on table public.supply_chain_audits from anon, authenticated;
grant all on table public.supply_chain_audits to service_role;
grant select on table public.supply_chain_audits to authenticated;
alter table public.supply_chain_audits enable row level security;

create policy "supply_chain_audits: members, custodians and platform admins read"
  on public.supply_chain_audits for select to authenticated
  using (
    private.is_org_member(organization_id)
    or exists (
      select 1 from public.batches b
      where b.id = supply_chain_audits.batch_id
        and (
          private.is_org_member(b.organization_id)
          or (b.custodian_organization_id is not null and private.is_org_member(b.custodian_organization_id))
        )
    )
    or private.is_platform_admin()
  );
