-- T2.2 — Draft finalization, canonical record commitments, chain operations, and
-- on-chain batch registration reconciliation.
--
-- Forward-only. Depends on 20261128170000 (tenancy), 20261128200000 + 20261129120000
-- (wallet authority), and 20261129090000 (T2.1 commodities & source lots).
--
-- Security model:
--   * Clients still cannot update `batches.lifecycle_status`, `record_hash`, or `chain_*`.
--   * `chain_operations` and `traceability_events` are readable by active members of the
--     owning organization (and platform admins), and writable ONLY by trusted server code
--     (`service_role`) after verifying tenant role, bound wallet, and real Devnet chain state.
--   * Once a lot leaves `draft`, its content and commitment fields are immutable.
--
-- Error codes:
--   42501 not permitted              22023 invalid argument
--   TA008 organization not active    TA021 unauthorized or unlinked wallet
--   TA101 immutable field changed    TA106 lot is not draft / already finalized
--   TA113 pending chain operation already exists for this lot

-- ---------------------------------------------------------------------------
-- 1. Extend batches with finalization commitment & Solana Devnet state
-- ---------------------------------------------------------------------------
alter table public.batches
  add column if not exists record_hash text
    check (record_hash is null or record_hash ~ '^[0-9a-f]{64}$'),
  add column if not exists canonical_payload_version smallint
    check (canonical_payload_version is null or canonical_payload_version > 0),
  add column if not exists finalized_at timestamptz,
  add column if not exists finalized_by uuid references public.profiles (id) on delete set null,
  add column if not exists chain_cluster text
    check (chain_cluster is null or chain_cluster in ('devnet', 'testnet', 'mainnet-beta')),
  add column if not exists chain_program_id text
    check (chain_program_id is null or chain_program_id ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  add column if not exists chain_batch_pda text
    check (chain_batch_pda is null or chain_batch_pda ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  add column if not exists chain_tx_signature text
    check (chain_tx_signature is null or chain_tx_signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,128}$'),
  add column if not exists chain_registered_at timestamptz;

create unique index if not exists batches_chain_pda_unique
  on public.batches (chain_cluster, chain_batch_pda)
  where chain_batch_pda is not null;

create function private.protect_batch_commitments()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.lifecycle_status <> 'draft' and (
    new.record_hash is distinct from old.record_hash
    or new.canonical_payload_version is distinct from old.canonical_payload_version
    or new.finalized_at is distinct from old.finalized_at
    or new.finalized_by is distinct from old.finalized_by
    or new.chain_cluster is distinct from old.chain_cluster
    or new.chain_program_id is distinct from old.chain_program_id
    or new.chain_batch_pda is distinct from old.chain_batch_pda
    or new.chain_tx_signature is distinct from old.chain_tx_signature
    or new.chain_registered_at is distinct from old.chain_registered_at
  ) then
    raise exception 'Finalized batch commitment and chain fields are immutable' using errcode = 'TA101';
  end if;
  return new;
end;
$$;

create trigger batches_protect_commitments
  before update on public.batches
  for each row execute function private.protect_batch_commitments();

revoke all on function private.protect_batch_commitments() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. chain_operations: lifecycle tracker (prepared -> submitted -> finalized -> synchronized)
-- ---------------------------------------------------------------------------
create table public.chain_operations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  batch_id uuid not null,
  operation_type text not null check (operation_type in ('register_batch')),
  status text not null check (
    status in ('prepared', 'submitted', 'finalized', 'synchronized', 'failed', 'rejected', 'unresolved')
  ),
  cluster text not null default 'devnet' check (cluster in ('devnet', 'testnet', 'mainnet-beta')),
  program_id text not null check (program_id ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  target_pda text not null check (target_pda ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  signer_wallet text not null check (signer_wallet ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  record_hash text not null check (record_hash ~ '^[0-9a-f]{64}$'),
  tx_signature text check (tx_signature is null or tx_signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,128}$'),
  error_code text check (error_code is null or char_length(error_code) <= 64),
  error_message text check (error_message is null or char_length(error_message) <= 1000),
  initiated_by uuid references public.profiles (id) on delete set null,
  prepared_at timestamptz not null default now(),
  submitted_at timestamptz,
  finalized_at timestamptz,
  synchronized_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint chain_operations_batch_fkey
    foreign key (batch_id, organization_id) references public.batches (id, organization_id) on delete restrict
);

create index chain_operations_batch_idx on public.chain_operations (batch_id, prepared_at desc);
create index chain_operations_org_status_idx on public.chain_operations (organization_id, status);

-- Prevent draft content, declared sources, or evidence from mutating while a register_batch
-- operation has been submitted and is awaiting on-chain confirmation/reconciliation.
create or replace function private.can_edit_batch(p_batch_id uuid, p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_batch_id is not null
    and exists (
      select 1 from public.batches b
      where b.id = p_batch_id
        and b.organization_id = p_organization_id
        and b.lifecycle_status = 'draft'
    )
    and not exists (
      select 1 from public.chain_operations op
      where op.batch_id = p_batch_id
        and op.operation_type = 'register_batch'
        and op.status in ('submitted', 'finalized', 'unresolved')
    )
    and private.can_write_org_records(p_organization_id);
$$;

alter policy "batches: owners and editors edit drafts"
  on public.batches
  using (private.can_edit_batch(id, organization_id))
  with check (private.can_edit_batch(id, organization_id));

create function private.forbid_batch_content_mutation_while_chain_pending()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch_id uuid := case when tg_table_name = 'batches' then coalesce(new.id, old.id) else coalesce(new.batch_id, old.batch_id) end;
begin
  if tg_table_name = 'batches' and tg_op = 'UPDATE' then
    if (new.reference, new.name, new.origin_country_code, new.origin_region, new.origin_locality,
        new.quantity, new.quantity_unit, new.production_period_start, new.production_period_end,
        new.details, new.notes)
       is not distinct from
       (old.reference, old.name, old.origin_country_code, old.origin_region, old.origin_locality,
        old.quantity, old.quantity_unit, old.production_period_start, old.production_period_end,
        old.details, old.notes) then
      return new;
    end if;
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

create trigger batches_lock_while_chain_pending
  before update on public.batches
  for each row execute function private.forbid_batch_content_mutation_while_chain_pending();

create trigger batch_source_declarations_lock_while_chain_pending
  before insert or update or delete on public.batch_source_declarations
  for each row execute function private.forbid_batch_content_mutation_while_chain_pending();

create trigger evidence_documents_lock_while_chain_pending
  before insert or delete on public.evidence_documents
  for each row execute function private.forbid_batch_content_mutation_while_chain_pending();

revoke all on function private.forbid_batch_content_mutation_while_chain_pending() from public, anon, authenticated;

create trigger chain_operations_set_updated_at
  before update on public.chain_operations
  for each row execute function private.set_updated_at();

revoke all on table public.chain_operations from anon, authenticated;
grant all on table public.chain_operations to service_role;
grant select on table public.chain_operations to authenticated;

alter table public.chain_operations enable row level security;

create policy "chain_operations: members and platform admins read"
  on public.chain_operations for select to authenticated
  using (private.is_org_member(organization_id) or private.is_platform_admin());

-- ---------------------------------------------------------------------------
-- 3. traceability_events: append-only provenance event ledger
-- ---------------------------------------------------------------------------
create table public.traceability_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  batch_id uuid not null,
  event_type text not null check (event_type in ('batch_registered_onchain')),
  actor_user_id uuid references public.profiles (id) on delete set null,
  actor_wallet text check (actor_wallet is null or actor_wallet ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  record_hash text check (record_hash is null or record_hash ~ '^[0-9a-f]{64}$'),
  tx_signature text check (tx_signature is null or tx_signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,128}$'),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint traceability_events_batch_fkey
    foreign key (batch_id, organization_id) references public.batches (id, organization_id) on delete restrict
);

create index traceability_events_batch_idx on public.traceability_events (batch_id, created_at desc);

create function private.forbid_traceability_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Traceability events are append-only and cannot be modified or deleted'
    using errcode = 'P0001';
end;
$$;

create trigger traceability_events_immutable
  before update or delete on public.traceability_events
  for each row execute function private.forbid_traceability_event_mutation();

revoke all on function private.forbid_traceability_event_mutation() from public, anon, authenticated;

revoke all on table public.traceability_events from anon, authenticated;
grant all on table public.traceability_events to service_role;
grant select on table public.traceability_events to authenticated;

alter table public.traceability_events enable row level security;

create policy "traceability_events: members and platform admins read"
  on public.traceability_events for select to authenticated
  using (private.is_org_member(organization_id) or private.is_platform_admin());

-- ---------------------------------------------------------------------------
-- 4. Server-only RPCs (service_role only; server verifies session, role, wallet, and Devnet RPC)
-- ---------------------------------------------------------------------------
create function public.prepare_batch_chain_operation(
  p_organization_id uuid,
  p_batch_id uuid,
  p_acting_user_id uuid,
  p_cluster text,
  p_program_id text,
  p_target_pda text,
  p_signer_wallet text,
  p_record_hash text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org public.organizations%rowtype;
  v_batch public.batches%rowtype;
  v_existing_op uuid;
  v_op_id uuid;
begin
  if p_organization_id is null or p_batch_id is null or p_acting_user_id is null then
    raise exception 'Organization, batch and user are required' using errcode = '22023';
  end if;
  if p_record_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid canonical SHA-256 record hash' using errcode = '22023';
  end if;

  select * into v_org from public.organizations o where o.id = p_organization_id;
  if not found or v_org.lifecycle_status <> 'active' then
    raise exception 'Organization must be active' using errcode = 'TA008';
  end if;

  if not exists (
    select 1 from public.organization_members m
    where m.organization_id = p_organization_id
      and m.user_id = p_acting_user_id
      and m.status = 'active'
      and m.role in ('owner', 'editor')
  ) then
    raise exception 'Active owner or editor membership required' using errcode = '42501';
  end if;

  if not private.is_authorized_org_wallet(p_organization_id, p_signer_wallet, p_cluster) then
    raise exception 'Signer wallet is not the active bound wallet for this organization' using errcode = 'TA021';
  end if;

  select * into v_batch
  from public.batches b
  where b.id = p_batch_id and b.organization_id = p_organization_id
  for update;

  if not found or v_batch.lifecycle_status <> 'draft' then
    raise exception 'Only draft lots can be registered on chain' using errcode = 'TA106';
  end if;

  -- If a submitted or unresolved operation is waiting reconciliation, do not allow a second tx.
  select op.id into v_existing_op
  from public.chain_operations op
  where op.batch_id = p_batch_id
    and op.operation_type = 'register_batch'
    and op.status in ('submitted', 'finalized', 'unresolved')
  order by op.prepared_at desc
  limit 1;
  if v_existing_op is not null then
    raise exception 'A chain operation is already pending reconciliation for this lot' using errcode = 'TA113';
  end if;

  -- Supersede any stale prepared-only rows for this draft lot.
  update public.chain_operations
     set status = 'failed',
         error_code = 'SUPERSEDED',
         error_message = 'Superseded by a newer prepare request before submission.'
   where batch_id = p_batch_id
     and operation_type = 'register_batch'
     and status = 'prepared';

  insert into public.chain_operations (
    organization_id,
    batch_id,
    operation_type,
    status,
    cluster,
    program_id,
    target_pda,
    signer_wallet,
    record_hash,
    initiated_by
  )
  values (
    p_organization_id,
    p_batch_id,
    'register_batch',
    'prepared',
    lower(btrim(p_cluster)),
    btrim(p_program_id),
    btrim(p_target_pda),
    btrim(p_signer_wallet),
    p_record_hash,
    p_acting_user_id
  )
  returning id into v_op_id;

  return v_op_id;
end;
$$;

create function public.mark_chain_operation_submitted(
  p_operation_id uuid,
  p_tx_signature text,
  p_acting_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_op public.chain_operations%rowtype;
begin
  if p_operation_id is null or p_acting_user_id is null or p_tx_signature !~ '^[1-9A-HJ-NP-Za-km-z]{64,128}$' then
    raise exception 'Invalid operation id or transaction signature' using errcode = '22023';
  end if;

  select * into v_op from public.chain_operations op where op.id = p_operation_id for update;
  if not found then
    raise exception 'Chain operation not found' using errcode = '22023';
  end if;

  if v_op.status = 'prepared' then
    update public.chain_operations
       set status = 'submitted',
           tx_signature = btrim(p_tx_signature),
           submitted_at = coalesce(submitted_at, now())
     where id = p_operation_id;
  end if;
end;
$$;

create function public.mark_chain_operation_failed(
  p_operation_id uuid,
  p_status text,
  p_error_code text,
  p_error_message text,
  p_acting_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_op public.chain_operations%rowtype;
begin
  if p_operation_id is null or p_acting_user_id is null or p_status not in ('failed', 'rejected', 'unresolved') then
    raise exception 'Invalid operation failure update' using errcode = '22023';
  end if;

  select * into v_op from public.chain_operations op where op.id = p_operation_id for update;
  if not found then
    raise exception 'Chain operation not found' using errcode = '22023';
  end if;

  if v_op.status in ('synchronized', 'finalized') then
    return;
  end if;

  update public.chain_operations
     set status = p_status,
         error_code = nullif(left(btrim(coalesce(p_error_code, '')), 64), ''),
         error_message = nullif(left(btrim(coalesce(p_error_message, '')), 1000), '')
   where id = p_operation_id;
end;
$$;

create function public.finalize_batch_from_chain(
  p_operation_id uuid,
  p_organization_id uuid,
  p_batch_id uuid,
  p_acting_user_id uuid,
  p_cluster text,
  p_program_id text,
  p_batch_pda text,
  p_signer_wallet text,
  p_record_hash text,
  p_tx_signature text,
  p_registered_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch public.batches%rowtype;
begin
  if p_organization_id is null or p_batch_id is null or p_acting_user_id is null then
    raise exception 'Organization, batch and user are required' using errcode = '22023';
  end if;

  select * into v_batch
  from public.batches b
  where b.id = p_batch_id and b.organization_id = p_organization_id
  for update;

  if not found then
    raise exception 'Batch not found' using errcode = '22023';
  end if;

  if v_batch.lifecycle_status <> 'draft' then
    if v_batch.record_hash = p_record_hash and v_batch.chain_batch_pda = p_batch_pda then
      if p_operation_id is not null then
        update public.chain_operations
           set status = 'synchronized',
               tx_signature = coalesce(tx_signature, btrim(p_tx_signature)),
               finalized_at = coalesce(finalized_at, now()),
               synchronized_at = coalesce(synchronized_at, now()),
               error_code = null,
               error_message = null
         where id = p_operation_id and organization_id = p_organization_id and batch_id = p_batch_id;
      end if;
      return;
    end if;
    raise exception 'Batch is already finalized with a different commitment' using errcode = 'TA106';
  end if;

  update public.batches
     set lifecycle_status = 'available',
         record_hash = p_record_hash,
         canonical_payload_version = 1,
         finalized_at = now(),
         finalized_by = p_acting_user_id,
         chain_cluster = lower(btrim(p_cluster)),
         chain_program_id = btrim(p_program_id),
         chain_batch_pda = btrim(p_batch_pda),
         chain_tx_signature = btrim(p_tx_signature),
         chain_registered_at = coalesce(p_registered_at, now())
   where id = p_batch_id and organization_id = p_organization_id;

  if p_operation_id is not null then
    update public.chain_operations
       set status = 'synchronized',
           tx_signature = btrim(p_tx_signature),
           finalized_at = coalesce(finalized_at, now()),
           synchronized_at = now(),
           error_code = null,
           error_message = null
     where id = p_operation_id and organization_id = p_organization_id and batch_id = p_batch_id;
  end if;

  insert into public.traceability_events (
    organization_id,
    batch_id,
    event_type,
    actor_user_id,
    actor_wallet,
    record_hash,
    tx_signature,
    payload
  )
  values (
    p_organization_id,
    p_batch_id,
    'batch_registered_onchain',
    p_acting_user_id,
    btrim(p_signer_wallet),
    p_record_hash,
    btrim(p_tx_signature),
    jsonb_build_object(
      'cluster', lower(btrim(p_cluster)),
      'program_id', btrim(p_program_id),
      'batch_pda', btrim(p_batch_pda),
      'canonical_payload_version', 1
    )
  );
end;
$$;

revoke all on function
  public.prepare_batch_chain_operation(uuid, uuid, uuid, text, text, text, text, text),
  public.mark_chain_operation_submitted(uuid, text, uuid),
  public.mark_chain_operation_failed(uuid, text, text, text, uuid),
  public.finalize_batch_from_chain(uuid, uuid, uuid, uuid, text, text, text, text, text, text, timestamptz)
from public, anon, authenticated;

grant execute on function
  public.prepare_batch_chain_operation(uuid, uuid, uuid, text, text, text, text, text),
  public.mark_chain_operation_submitted(uuid, text, uuid),
  public.mark_chain_operation_failed(uuid, text, text, text, uuid),
  public.finalize_batch_from_chain(uuid, uuid, uuid, uuid, text, text, text, text, text, text, timestamptz)
to service_role;
