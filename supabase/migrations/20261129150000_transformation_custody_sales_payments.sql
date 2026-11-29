-- T2.3 – T3.3 — Two-input transformation lineage, lifecycle corrections, two-party custody,
-- commercial sales, and bank-payment verification records.
--
-- Forward-only. Depends on 20261129130000 (T2.2 batch finalization).
--
-- Trust model (unchanged from T2.2): Solana Devnet is authoritative for lifecycle,
-- custody, sale status, and payment. Every column mirrored from the chain is written
-- ONLY by trusted server code (service_role) after it re-reads the on-chain accounts.
-- Clients never write custody, sale status, payment, or lineage directly.
--
-- Error codes:
--   42501 not permitted          22023 invalid argument
--   TA106 lot is not draft        TA120 published history is immutable
--   TA121 sale terms immutable    TA122 bank review blocked until fee is confirmed

-- 0. Forward fix for 20261129130000 (commit 22b9bd9): the pending-chain-operation lock
-- evaluated `new.batch_id` while firing on `batches` (which has no such column), so EVERY
-- update of a lot failed with "record new has no field batch_id", including T2.2's own
-- finalize_batch_from_chain. Same behavior, with the batch id resolved per table.
create or replace function private.forbid_batch_content_mutation_while_chain_pending()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch_id uuid;
begin
  if tg_table_name = 'batches' then
    v_batch_id := coalesce(new.id, old.id);
    if tg_op = 'UPDATE'
       and (new.reference, new.name, new.origin_country_code, new.origin_region, new.origin_locality,
            new.quantity, new.quantity_unit, new.production_period_start, new.production_period_end,
            new.details, new.notes)
           is not distinct from
           (old.reference, old.name, old.origin_country_code, old.origin_region, old.origin_locality,
            old.quantity, old.quantity_unit, old.production_period_start, old.production_period_end,
            old.details, old.notes) then
      return new;
    end if;
  elsif tg_op = 'DELETE' then
    v_batch_id := old.batch_id;
  else
    v_batch_id := new.batch_id;
  end if;

  if exists (
    select 1 from public.chain_operations op
    where op.batch_id = v_batch_id
      and op.operation_type = 'register_batch'
      and op.status in ('submitted', 'finalized', 'unresolved')
  ) then
    raise exception 'A chain operation is already pending reconciliation for this lot' using errcode = 'TA113';
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function private.forbid_batch_content_mutation_while_chain_pending() from public, anon, authenticated;

-- NOTE: the new enum value is only referenced inside function bodies below, so this file
-- also works when the whole script runs in one transaction (Supabase SQL editor).
alter type public.batch_kind add value if not exists 'transformed';

-- ---------------------------------------------------------------------------
-- 1. Batches: current custodian organization (mirrored from BatchAccount)
-- ---------------------------------------------------------------------------
alter table public.batches
  add column if not exists custodian_organization_id uuid references public.organizations (id) on delete restrict,
  add column if not exists chain_synced_at timestamptz;

comment on column public.batches.custodian_organization_id is
  'Current custodian organization mirrored from the on-chain BatchAccount. NULL means the originating organization (organization_id).';

create index if not exists batches_custodian_idx on public.batches (custodian_organization_id)
  where custodian_organization_id is not null;

-- Custodian organizations can read the lots they hold (and their declared sources /
-- evidence metadata are still restricted to the originating organization).
create policy "batches: custodian members read"
  on public.batches for select to authenticated
  using (custodian_organization_id is not null and private.is_org_member(custodian_organization_id));

-- Published (non-draft) lots can never be deleted, even by service_role.
create function private.forbid_published_batch_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.lifecycle_status <> 'draft' then
    raise exception 'Published lots are permanent history and cannot be deleted' using errcode = 'TA120';
  end if;
  return old;
end;
$$;

create trigger batches_forbid_published_delete
  before delete on public.batches
  for each row execute function private.forbid_published_batch_delete();

revoke all on function private.forbid_published_batch_delete() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Lineage: transformation outputs reference exactly two parent lots
-- ---------------------------------------------------------------------------
create table public.batch_lineage (
  child_batch_id uuid not null,
  child_organization_id uuid not null,
  parent_batch_id uuid not null references public.batches (id) on delete restrict,
  position smallint not null check (position in (1, 2)),
  created_at timestamptz not null default now(),
  primary key (child_batch_id, position),
  constraint batch_lineage_child_fkey
    foreign key (child_batch_id, child_organization_id) references public.batches (id, organization_id) on delete cascade,
  constraint batch_lineage_distinct_parent unique (child_batch_id, parent_batch_id),
  constraint batch_lineage_not_self check (child_batch_id <> parent_batch_id)
);
create index batch_lineage_parent_idx on public.batch_lineage (parent_batch_id);

create function private.protect_batch_lineage()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.batches b
    where b.id = coalesce(old.child_batch_id, new.child_batch_id) and b.lifecycle_status <> 'draft'
  ) then
    raise exception 'Lineage of a published lot is immutable' using errcode = 'TA120';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger batch_lineage_protect
  before update or delete on public.batch_lineage
  for each row execute function private.protect_batch_lineage();

revoke all on function private.protect_batch_lineage() from public, anon, authenticated;

revoke all on table public.batch_lineage from anon, authenticated;
grant all on table public.batch_lineage to service_role;
grant select on table public.batch_lineage to authenticated;
alter table public.batch_lineage enable row level security;

create policy "batch_lineage: child organization members read"
  on public.batch_lineage for select to authenticated
  using (private.is_org_member(child_organization_id) or private.is_platform_admin());

-- Draft transformation output: created by trusted server code after it verified the
-- caller's role and that both parents are available lots held by the organization.
create function public.create_transformation_draft(
  p_organization_id uuid,
  p_acting_user_id uuid,
  p_parent_a uuid,
  p_parent_b uuid,
  p_name text,
  p_reference text,
  p_quantity numeric,
  p_quantity_unit public.quantity_unit,
  p_notes text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.batches%rowtype;
  v_b public.batches%rowtype;
  v_id uuid := gen_random_uuid();
begin
  if p_parent_a is null or p_parent_b is null or p_parent_a = p_parent_b then
    raise exception 'Select two different input lots' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.organization_members m
    where m.organization_id = p_organization_id and m.user_id = p_acting_user_id
      and m.status = 'active' and m.role in ('owner', 'editor')
  ) then
    raise exception 'Active owner or editor membership required' using errcode = '42501';
  end if;

  select * into v_a from public.batches where id = p_parent_a for update;
  select * into v_b from public.batches where id = p_parent_b for update;
  if v_a.id is null or v_b.id is null then
    raise exception 'Input lot not found' using errcode = '22023';
  end if;
  if v_a.lifecycle_status <> 'available' or v_b.lifecycle_status <> 'available' then
    raise exception 'Both input lots must be published and available' using errcode = 'TA106';
  end if;
  if coalesce(v_a.custodian_organization_id, v_a.organization_id) <> p_organization_id
     or coalesce(v_b.custodian_organization_id, v_b.organization_id) <> p_organization_id then
    raise exception 'Both input lots must be held by this organization' using errcode = '42501';
  end if;

  insert into public.batches (
    id, organization_id, batch_kind, commodity_code, reference, name, origin_country_code,
    origin_region, origin_locality, quantity, quantity_unit, details, notes, lifecycle_status, created_by
  )
  values (
    v_id, p_organization_id, 'transformed', v_a.commodity_code, nullif(btrim(coalesce(p_reference, '')), ''),
    btrim(p_name), v_a.origin_country_code, null, null, p_quantity, p_quantity_unit, v_a.details,
    nullif(btrim(coalesce(p_notes, '')), ''), 'draft', p_acting_user_id
  );

  insert into public.batch_lineage (child_batch_id, child_organization_id, parent_batch_id, position)
  values (v_id, p_organization_id, p_parent_a, 1), (v_id, p_organization_id, p_parent_b, 2);

  return v_id;
end;
$$;

revoke all on function public.create_transformation_draft(uuid, uuid, uuid, uuid, text, text, numeric, public.quantity_unit, text)
  from public, anon, authenticated;
grant execute on function public.create_transformation_draft(uuid, uuid, uuid, uuid, text, text, numeric, public.quantity_unit, text)
  to service_role;

-- ---------------------------------------------------------------------------
-- 3. Traceability events: allow the new on-chain event types
-- ---------------------------------------------------------------------------
-- approved-destructive: T2.3-T3.4 widen event_type check only (drop + immediate re-add, no data touched); migration approved by deployment owner 2026-11-29
alter table public.traceability_events drop constraint if exists traceability_events_event_type_check;
alter table public.traceability_events add constraint traceability_events_event_type_check check (
  event_type in (
    'batch_registered_onchain', 'batch_transformed_onchain', 'batch_consumed_onchain',
    'custody_transfer_initiated', 'custody_transfer_accepted', 'custody_transfer_cancelled',
    'sale_created', 'sale_accepted', 'sale_paid', 'sale_completed', 'sale_cancelled',
    'batch_correction_appended'
  )
);

-- ---------------------------------------------------------------------------
-- 4. Append-only corrections (T2.4)
-- ---------------------------------------------------------------------------
create table public.batch_corrections (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null,
  organization_id uuid not null,
  version integer not null check (version > 0),
  corrections jsonb not null check (jsonb_typeof(corrections) = 'object' and corrections <> '{}'::jsonb),
  reason text not null check (char_length(btrim(reason)) between 5 and 2000),
  original_record_hash text check (original_record_hash is null or original_record_hash ~ '^[0-9a-f]{64}$'),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint batch_corrections_batch_fkey
    foreign key (batch_id, organization_id) references public.batches (id, organization_id) on delete restrict,
  constraint batch_corrections_version_unique unique (batch_id, version)
);

create trigger batch_corrections_immutable
  before update or delete on public.batch_corrections
  for each row execute function private.forbid_traceability_event_mutation();

create table public.batch_review_flags (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches (id) on delete restrict,
  source_correction_id uuid not null references public.batch_corrections (id) on delete restrict,
  reason text not null,
  created_at timestamptz not null default now(),
  constraint batch_review_flags_unique unique (batch_id, source_correction_id)
);

revoke all on table public.batch_corrections, public.batch_review_flags from anon, authenticated;
grant all on table public.batch_corrections, public.batch_review_flags to service_role;
grant select on table public.batch_corrections, public.batch_review_flags to authenticated;
alter table public.batch_corrections enable row level security;
alter table public.batch_review_flags enable row level security;

create policy "batch_corrections: members read"
  on public.batch_corrections for select to authenticated
  using (private.is_org_member(organization_id) or private.is_platform_admin());

create policy "batch_review_flags: holders read"
  on public.batch_review_flags for select to authenticated
  using (
    exists (
      select 1 from public.batches b
      where b.id = batch_id
        and (private.is_org_member(b.organization_id)
             or private.is_org_member(coalesce(b.custodian_organization_id, b.organization_id)))
    )
    or private.is_platform_admin()
  );

-- Owners/editors append a versioned correction to a PUBLISHED lot. The original row and
-- its on-chain commitment stay unchanged; quantity/unit can never be corrected. Every
-- transitive descendant receives a review flag.
create function public.append_batch_correction(p_batch_id uuid, p_corrections jsonb, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch public.batches%rowtype;
  v_version integer;
  v_id uuid;
  v_key text;
begin
  select * into v_batch from public.batches b where b.id = p_batch_id for update;
  if not found then
    raise exception 'Lot not found' using errcode = '22023';
  end if;
  if not private.can_write_org_records(v_batch.organization_id) then
    raise exception 'Owner or editor role required' using errcode = '42501';
  end if;
  if v_batch.lifecycle_status = 'draft' then
    raise exception 'Drafts are edited directly; corrections apply to published lots' using errcode = 'TA106';
  end if;
  if p_corrections is null or jsonb_typeof(p_corrections) <> 'object' or p_corrections = '{}'::jsonb then
    raise exception 'Provide at least one corrected field' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_corrections) loop
    if v_key not in ('name', 'notes', 'origin_region', 'origin_locality', 'details') then
      raise exception 'Field % cannot be corrected (quantities and identity are permanent)', v_key using errcode = '22023';
    end if;
  end loop;

  select coalesce(max(version), 0) + 1 into v_version from public.batch_corrections where batch_id = p_batch_id;

  insert into public.batch_corrections (batch_id, organization_id, version, corrections, reason, original_record_hash, created_by)
  values (p_batch_id, v_batch.organization_id, v_version, p_corrections, btrim(p_reason), v_batch.record_hash, auth.uid())
  returning id into v_id;

  insert into public.batch_review_flags (batch_id, source_correction_id, reason)
  with recursive descendants(id) as (
    select l.child_batch_id from public.batch_lineage l where l.parent_batch_id = p_batch_id
    union
    select l.child_batch_id from public.batch_lineage l join descendants d on l.parent_batch_id = d.id
  )
  select d.id, v_id, format('Upstream lot %s received correction v%s', v_batch.reference, v_version)
  from descendants d
  on conflict do nothing;

  insert into public.traceability_events (organization_id, batch_id, event_type, actor_user_id, record_hash, payload)
  values (v_batch.organization_id, p_batch_id, 'batch_correction_appended', auth.uid(), v_batch.record_hash,
          jsonb_build_object('version', v_version, 'fields', (select jsonb_agg(k) from jsonb_object_keys(p_corrections) k)));

  return v_id;
end;
$$;

revoke all on function public.append_batch_correction(uuid, jsonb, text) from public, anon;
grant execute on function public.append_batch_correction(uuid, jsonb, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. Commercial sales (T2.6) — terms are immutable once written
-- ---------------------------------------------------------------------------
create table public.sales (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches (id) on delete restrict,
  seller_organization_id uuid not null references public.organizations (id) on delete restrict,
  buyer_organization_id uuid not null references public.organizations (id) on delete restrict,
  price_lamports bigint not null check (price_lamports > 0),
  payment_method text not null check (payment_method in ('sol', 'bank')),
  terms jsonb not null check (jsonb_typeof(terms) = 'object'),
  terms_hash text not null check (terms_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'prepared'
    check (status in ('prepared', 'proposed', 'accepted', 'paid', 'completed', 'cancelled')),
  create_tx text check (create_tx is null or create_tx ~ '^[1-9A-HJ-NP-Za-km-z]{64,128}$'),
  accept_tx text check (accept_tx is null or accept_tx ~ '^[1-9A-HJ-NP-Za-km-z]{64,128}$'),
  payment_tx text check (payment_tx is null or payment_tx ~ '^[1-9A-HJ-NP-Za-km-z]{64,128}$'),
  completion_tx text check (completion_tx is null or completion_tx ~ '^[1-9A-HJ-NP-Za-km-z]{64,128}$'),
  paid_by_wallet text,
  paid_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sales_distinct_parties check (seller_organization_id <> buyer_organization_id)
);
create index sales_seller_idx on public.sales (seller_organization_id, created_at desc);
create index sales_buyer_idx on public.sales (buyer_organization_id, created_at desc);
create index sales_batch_idx on public.sales (batch_id);

create trigger sales_set_updated_at
  before update on public.sales
  for each row execute function private.set_updated_at();

create function private.protect_sale_terms()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.batch_id, new.seller_organization_id, new.buyer_organization_id, new.price_lamports,
      new.payment_method, new.terms, new.terms_hash)
     is distinct from
     (old.batch_id, old.seller_organization_id, old.buyer_organization_id, old.price_lamports,
      old.payment_method, old.terms, old.terms_hash) then
    raise exception 'Agreed sale terms cannot be modified' using errcode = 'TA121';
  end if;
  return new;
end;
$$;

create trigger sales_protect_terms
  before update on public.sales
  for each row execute function private.protect_sale_terms();

revoke all on function private.protect_sale_terms() from public, anon, authenticated;

revoke all on table public.sales from anon, authenticated;
grant all on table public.sales to service_role;
grant select on table public.sales to authenticated;
alter table public.sales enable row level security;

create policy "sales: parties and platform admins read"
  on public.sales for select to authenticated
  using (
    private.is_org_member(seller_organization_id)
    or private.is_org_member(buyer_organization_id)
    or private.is_platform_admin()
  );

-- ---------------------------------------------------------------------------
-- 6. Custody transfers (T2.5) — history of on-chain CustodyTransfer accounts
-- ---------------------------------------------------------------------------
create table public.custody_transfers (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.batches (id) on delete restrict,
  from_organization_id uuid not null references public.organizations (id) on delete restrict,
  to_organization_id uuid not null references public.organizations (id) on delete restrict,
  sale_id uuid references public.sales (id) on delete restrict,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'cancelled')),
  initiate_tx text check (initiate_tx is null or initiate_tx ~ '^[1-9A-HJ-NP-Za-km-z]{64,128}$'),
  resolve_tx text check (resolve_tx is null or resolve_tx ~ '^[1-9A-HJ-NP-Za-km-z]{64,128}$'),
  initiated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint custody_transfers_distinct_parties check (from_organization_id <> to_organization_id)
);
create unique index custody_transfers_one_pending on public.custody_transfers (batch_id) where status = 'pending';
create index custody_transfers_to_idx on public.custody_transfers (to_organization_id, created_at desc);
create index custody_transfers_from_idx on public.custody_transfers (from_organization_id, created_at desc);

create trigger custody_transfers_set_updated_at
  before update on public.custody_transfers
  for each row execute function private.set_updated_at();

revoke all on table public.custody_transfers from anon, authenticated;
grant all on table public.custody_transfers to service_role;
grant select on table public.custody_transfers to authenticated;
alter table public.custody_transfers enable row level security;

create policy "custody_transfers: parties and platform admins read"
  on public.custody_transfers for select to authenticated
  using (
    private.is_org_member(from_organization_id)
    or private.is_org_member(to_organization_id)
    or private.is_platform_admin()
  );

-- ---------------------------------------------------------------------------
-- 7. Bank-payment verification (T3.2 / T3.3)
-- ---------------------------------------------------------------------------
create table public.bank_payment_submissions (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null unique references public.sales (id) on delete restrict,
  -- Seller payment (buyer -> seller), separate from the platform verification fee.
  seller_beneficiary text not null check (char_length(btrim(seller_beneficiary)) between 2 and 200),
  seller_payment_reference text not null check (char_length(btrim(seller_payment_reference)) between 2 and 120),
  receipt_storage_path text,
  receipt_sha256 text check (receipt_sha256 is null or receipt_sha256 ~ '^[0-9a-f]{64}$'),
  -- Platform verification fee (buyer -> platform), disclosed before submission.
  fee_beneficiary text not null,
  fee_reference text not null check (char_length(btrim(fee_reference)) between 2 and 120),
  fee_amount_minor bigint not null check (fee_amount_minor >= 0),
  fee_currency text not null check (fee_currency ~ '^[A-Z]{3}$'),
  fee_status text not null default 'unpaid' check (fee_status in ('unpaid', 'confirmed_simulated', 'confirmed')),
  fee_confirmed_at timestamptz,
  review_status text not null default 'awaiting_fee'
    check (review_status in ('awaiting_fee', 'ready_for_review', 'approved', 'rejected')),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 2000),
  decision_hash text check (decision_hash is null or decision_hash ~ '^[0-9a-f]{64}$'),
  attestation_tx text check (attestation_tx is null or attestation_tx ~ '^[1-9A-HJ-NP-Za-km-z]{64,128}$'),
  submitted_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger bank_payment_submissions_set_updated_at
  before update on public.bank_payment_submissions
  for each row execute function private.set_updated_at();

create function private.guard_bank_review()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.review_status in ('ready_for_review', 'approved', 'rejected') and new.fee_status = 'unpaid' then
    raise exception 'Admin review is blocked until the verification fee is confirmed' using errcode = 'TA122';
  end if;
  if tg_op = 'UPDATE' and old.review_status in ('approved', 'rejected') and new.review_status <> old.review_status then
    raise exception 'A recorded review decision cannot be changed' using errcode = 'TA120';
  end if;
  if new.receipt_storage_path is null and new.review_status in ('ready_for_review', 'approved') then
    raise exception 'A payment receipt is required before review' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger bank_payment_submissions_guard
  before insert or update on public.bank_payment_submissions
  for each row execute function private.guard_bank_review();

revoke all on function private.guard_bank_review() from public, anon, authenticated;

revoke all on table public.bank_payment_submissions from anon, authenticated;
grant all on table public.bank_payment_submissions to service_role;
grant select on table public.bank_payment_submissions to authenticated;
alter table public.bank_payment_submissions enable row level security;

create policy "bank_payment_submissions: parties and platform admins read"
  on public.bank_payment_submissions for select to authenticated
  using (
    exists (
      select 1 from public.sales s
      where s.id = sale_id
        and (private.is_org_member(s.seller_organization_id) or private.is_org_member(s.buyer_organization_id))
    )
    or private.is_platform_admin()
  );

-- Private receipts bucket: no client policies at all. Trusted server code uploads with
-- service_role and serves short-lived signed URLs only to sale parties / platform admins.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sale-payment-evidence', 'sale-payment-evidence', false, 10485760,
        array['application/pdf', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;

-- Append-only audit trail of every bank-payment review step (fee confirmation, decision,
-- attestation). Platform admins and the sale parties can read it; only server code writes.
create table public.bank_review_events (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.bank_payment_submissions (id) on delete restrict,
  actor_user_id uuid references public.profiles (id) on delete set null,
  action text not null check (action in ('evidence_submitted', 'fee_confirmed_simulated', 'approved', 'rejected', 'attested_onchain')),
  note text check (note is null or char_length(note) <= 2000),
  decision_hash text check (decision_hash is null or decision_hash ~ '^[0-9a-f]{64}$'),
  tx_signature text check (tx_signature is null or tx_signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,128}$'),
  created_at timestamptz not null default now()
);

create trigger bank_review_events_immutable
  before update or delete on public.bank_review_events
  for each row execute function private.forbid_traceability_event_mutation();

revoke all on table public.bank_review_events from anon, authenticated;
grant all on table public.bank_review_events to service_role;
grant select on table public.bank_review_events to authenticated;
alter table public.bank_review_events enable row level security;

create policy "bank_review_events: parties and platform admins read"
  on public.bank_review_events for select to authenticated
  using (
    private.is_platform_admin()
    or exists (
      select 1 from public.bank_payment_submissions b join public.sales s on s.id = b.sale_id
      where b.id = submission_id
        and (private.is_org_member(s.seller_organization_id) or private.is_org_member(s.buyer_organization_id))
    )
  );

-- Counterparties may read the basic lot row they are about to receive or buy (needed to
-- review an incoming transfer or sale). Declared sources and evidence stay private.
create policy "batches: transfer recipients and buyers read"
  on public.batches for select to authenticated
  using (
    exists (
      select 1 from public.custody_transfers t
      where t.batch_id = batches.id and t.status = 'pending' and private.is_org_member(t.to_organization_id)
    )
    or exists (
      select 1 from public.sales s
      where s.batch_id = batches.id and private.is_org_member(s.buyer_organization_id)
    )
  );
