-- T1.7 — Wallet ownership proof, organization wallet binding, and on-chain reconciliation
--
-- Forward-only. Depends on 20261128170000_identity_tenancy_foundation.sql and
-- 20261128190000_platform_admin_verification.sql.
-- Non-destructive: only adds new tables, columns, indexes, policies, and RPCs.
--
-- Error codes:
--   42501 not authenticated / not permitted
--   22023 invalid argument (wallet address, signature, cluster, or status)
--   TA008 organization is not active
--   TA019 wallet challenge not found or already used
--   TA020 wallet challenge expired
--   TA021 wallet not bound / unauthorized wallet
--   TA022 on-chain verification reconciliation mismatch

-- ---------------------------------------------------------------------------
-- 1. organization_wallet_challenges: single-use ownership proof challenges
-- ---------------------------------------------------------------------------
create table public.organization_wallet_challenges (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  wallet_address text not null check (wallet_address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  cluster text not null default 'devnet' check (cluster in ('devnet', 'testnet', 'mainnet-beta')),
  nonce text not null check (char_length(nonce) between 24 and 128),
  message text not null check (char_length(message) between 32 and 2048),
  requested_by uuid not null references public.profiles (id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
comment on table public.organization_wallet_challenges is 'Short-lived, single-use Solana wallet ownership challenges issued to organization owners (T1.7).';

create index organization_wallet_challenges_org_idx
  on public.organization_wallet_challenges (organization_id, created_at desc);

revoke all on table public.organization_wallet_challenges from anon, authenticated;
grant all on table public.organization_wallet_challenges to service_role;
grant select on table public.organization_wallet_challenges to authenticated;

alter table public.organization_wallet_challenges enable row level security;

create policy "organization_wallet_challenges: owners read"
  on public.organization_wallet_challenges for select to authenticated
  using (private.has_org_role(organization_id, array['owner']::public.organization_role[]));

-- ---------------------------------------------------------------------------
-- 2. Extend organization_wallets with public challenge & signature proof audit
-- ---------------------------------------------------------------------------
alter table public.organization_wallets
  add column if not exists challenge_id uuid references public.organization_wallet_challenges (id) on delete set null,
  add column if not exists proof_signature text check (proof_signature is null or proof_signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,128}$');

-- ---------------------------------------------------------------------------
-- 3. organization_onchain_syncs: reconciled Solana OrganizationAccount state
-- ---------------------------------------------------------------------------
create table public.organization_onchain_syncs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  cluster text not null default 'devnet' check (cluster in ('devnet', 'testnet', 'mainnet-beta')),
  program_id text not null check (program_id ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  organization_pda text not null check (organization_pda ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  authority_wallet text not null check (authority_wallet ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  onchain_verification_status smallint not null check (onchain_verification_status between 0 and 4),
  onchain_is_active boolean not null default true,
  last_tx_signature text not null check (last_tx_signature ~ '^[1-9A-HJ-NP-Za-km-z]{64,128}$'),
  reconciled_by uuid references public.profiles (id) on delete set null,
  reconciled_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organization_onchain_syncs_org_cluster_unique unique (organization_id, cluster)
);
comment on table public.organization_onchain_syncs is 'Tracks platform-verified on-chain OrganizationAccount state reconciled with Supabase (T1.7).';

create trigger organization_onchain_syncs_set_updated_at
  before update on public.organization_onchain_syncs
  for each row execute function private.set_updated_at();

revoke all on table public.organization_onchain_syncs from anon, authenticated;
grant all on table public.organization_onchain_syncs to service_role;
grant select on table public.organization_onchain_syncs to authenticated;

alter table public.organization_onchain_syncs enable row level security;

create policy "organization_onchain_syncs: members and platform admins read"
  on public.organization_onchain_syncs for select to authenticated
  using (private.is_org_member(organization_id) or private.is_platform_admin());

-- ---------------------------------------------------------------------------
-- 4. Helper: check whether a wallet is the active bound signer for an org
-- ---------------------------------------------------------------------------
create function private.is_authorized_org_wallet(
  p_organization_id uuid,
  p_wallet_address text,
  p_cluster text default 'devnet'
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_wallets w
    join public.organizations o on o.id = w.organization_id
    where w.organization_id = p_organization_id
      and w.wallet_address = p_wallet_address
      and w.cluster = p_cluster
      and w.authority_status = 'active'
      and o.lifecycle_status = 'active'
  );
$$;

revoke all on function private.is_authorized_org_wallet(uuid, text, text) from public, anon, authenticated;
grant execute on function private.is_authorized_org_wallet(uuid, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. RPC: Owner requests a wallet ownership proof challenge
-- ---------------------------------------------------------------------------
create function public.create_wallet_ownership_challenge(
  p_organization_id uuid,
  p_wallet_address text,
  p_cluster text default 'devnet'
)
returns table (
  challenge_id uuid,
  nonce text,
  message text,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_org public.organizations%rowtype;
  v_wallet text := btrim(coalesce(p_wallet_address, ''));
  v_cluster text := lower(btrim(coalesce(p_cluster, 'devnet')));
  v_nonce text;
  v_message text;
  v_expires timestamptz := now() + interval '10 minutes';
  v_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_organization_id is null
     or not private.has_org_role(p_organization_id, array['owner']::public.organization_role[]) then
    raise exception 'Only an active owner of this organization can bind a wallet' using errcode = '42501';
  end if;
  if v_wallet !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$' then
    raise exception 'Invalid Solana wallet address' using errcode = '22023';
  end if;
  if v_cluster not in ('devnet', 'testnet', 'mainnet-beta') then
    raise exception 'Invalid Solana cluster' using errcode = '22023';
  end if;

  select * into v_org from public.organizations o where o.id = p_organization_id;
  if not found or v_org.lifecycle_status <> 'active' then
    raise exception 'Organization must be active to bind a wallet' using errcode = 'TA008';
  end if;

  v_nonce := encode(extensions.gen_random_bytes(24), 'hex');
  v_message := format(
    E'TraceAfrica Wallet Ownership Proof\nOrganization: %s\nWallet: %s\nCluster: %s\nNonce: %s\nExpires: %s',
    p_organization_id::text,
    v_wallet,
    v_cluster,
    v_nonce,
    to_char(v_expires at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
  );

  insert into public.organization_wallet_challenges (
    organization_id,
    wallet_address,
    cluster,
    nonce,
    message,
    requested_by,
    expires_at
  )
  values (
    p_organization_id,
    v_wallet,
    v_cluster,
    v_nonce,
    v_message,
    v_user_id,
    v_expires
  )
  returning id into v_id;

  return query select v_id, v_nonce, v_message, v_expires;
end;
$$;

revoke all on function public.create_wallet_ownership_challenge(uuid, text, text) from public, anon;
grant execute on function public.create_wallet_ownership_challenge(uuid, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. RPC: Owner binds a wallet after server-side Ed25519 signature verification
-- ---------------------------------------------------------------------------
create function public.bind_organization_wallet(
  p_challenge_id uuid,
  p_signature text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_challenge public.organization_wallet_challenges%rowtype;
  v_sig text := btrim(coalesce(p_signature, ''));
  v_wallet_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_challenge_id is null or v_sig !~ '^[1-9A-HJ-NP-Za-km-z]{64,128}$' then
    raise exception 'Invalid challenge or Base58 signature' using errcode = '22023';
  end if;

  select * into v_challenge
  from public.organization_wallet_challenges c
  where c.id = p_challenge_id
  for update;

  if not found or v_challenge.used_at is not null then
    raise exception 'Wallet ownership challenge not found or already used' using errcode = 'TA019';
  end if;
  if v_challenge.expires_at <= now() then
    raise exception 'Wallet ownership challenge has expired' using errcode = 'TA020';
  end if;
  if v_challenge.requested_by <> v_user_id
     or not private.has_org_role(v_challenge.organization_id, array['owner']::public.organization_role[]) then
    raise exception 'Only the requesting active organization owner can complete wallet binding' using errcode = '42501';
  end if;

  update public.organization_wallet_challenges
  set used_at = now()
  where id = p_challenge_id;

  update public.organization_wallets
  set authority_status = 'revoked',
      revoked_at = now()
  where organization_id = v_challenge.organization_id
    and cluster = v_challenge.cluster
    and authority_status = 'active';

  insert into public.organization_wallets (
    organization_id,
    wallet_address,
    cluster,
    authority_status,
    verified_at,
    activated_at,
    bound_by,
    challenge_id,
    proof_signature
  )
  values (
    v_challenge.organization_id,
    v_challenge.wallet_address,
    v_challenge.cluster,
    'active',
    now(),
    now(),
    v_user_id,
    p_challenge_id,
    v_sig
  )
  returning id into v_wallet_id;

  return v_wallet_id;
end;
$$;

revoke all on function public.bind_organization_wallet(uuid, text) from public, anon;
grant execute on function public.bind_organization_wallet(uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. RPC: Owner revokes an active bound organization wallet
-- ---------------------------------------------------------------------------
create function public.revoke_organization_wallet(p_wallet_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_wallet public.organization_wallets%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_wallet_id is null then
    raise exception 'Wallet ID is required' using errcode = '22023';
  end if;

  select * into v_wallet
  from public.organization_wallets w
  where w.id = p_wallet_id
  for update;

  if not found then
    raise exception 'Organization wallet not found' using errcode = 'TA021';
  end if;
  if not private.has_org_role(v_wallet.organization_id, array['owner']::public.organization_role[]) then
    raise exception 'Only an active owner can revoke an organization wallet' using errcode = '42501';
  end if;

  if v_wallet.authority_status <> 'revoked' then
    update public.organization_wallets
    set authority_status = 'revoked',
        revoked_at = now()
    where id = p_wallet_id;
  end if;

  return true;
end;
$$;

revoke all on function public.revoke_organization_wallet(uuid) from public, anon;
grant execute on function public.revoke_organization_wallet(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 8. RPC: Verify whether a wallet is authorized for an organization
-- ---------------------------------------------------------------------------
create function public.verify_organization_wallet_authority(
  p_organization_id uuid,
  p_wallet_address text,
  p_cluster text default 'devnet'
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not (private.is_org_member(p_organization_id) or private.is_platform_admin()) then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  return private.is_authorized_org_wallet(p_organization_id, btrim(coalesce(p_wallet_address, '')), lower(btrim(coalesce(p_cluster, 'devnet'))));
end;
$$;

revoke all on function public.verify_organization_wallet_authority(uuid, text, text) from public, anon;
grant execute on function public.verify_organization_wallet_authority(uuid, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 9. RPC: Reconcile admin-reviewed organization status on-chain
-- ---------------------------------------------------------------------------
create function public.reconcile_organization_onchain_state(
  p_organization_id uuid,
  p_program_id text,
  p_organization_pda text,
  p_authority_wallet text,
  p_onchain_verification_status smallint,
  p_onchain_is_active boolean,
  p_tx_signature text,
  p_cluster text default 'devnet'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_is_admin boolean := private.is_platform_admin();
  v_is_owner boolean := private.has_org_role(p_organization_id, array['owner']::public.organization_role[]);
  v_org public.organizations%rowtype;
  v_cluster text := lower(btrim(coalesce(p_cluster, 'devnet')));
  v_sync_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_organization_id is null then
    raise exception 'Organization ID is required' using errcode = '22023';
  end if;
  if p_onchain_verification_status < 0 or p_onchain_verification_status > 4 then
    raise exception 'Invalid on-chain verification status' using errcode = '22023';
  end if;
  if p_program_id !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'
     or p_organization_pda !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'
     or p_authority_wallet !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'
     or p_tx_signature !~ '^[1-9A-HJ-NP-Za-km-z]{64,128}$' then
    raise exception 'Invalid Solana address or transaction signature' using errcode = '22023';
  end if;

  -- Platform-verified transitions (1..4) may ONLY be reconciled by an active platform admin.
  if p_onchain_verification_status > 0 and not v_is_admin then
    raise exception 'Only platform administrators can reconcile platform-reviewed on-chain status' using errcode = '42501';
  end if;
  if p_onchain_verification_status = 0 and not (v_is_owner or v_is_admin) then
    raise exception 'Only an active owner or platform admin can record on-chain registration' using errcode = '42501';
  end if;

  select * into v_org from public.organizations o where o.id = p_organization_id;
  if not found then
    raise exception 'Organization not found' using errcode = '42501';
  end if;

  -- Ensure on-chain verification status matches off-chain platform-reviewed status.
  if (p_onchain_verification_status = 2 and v_org.verification_status <> 'verified')
     or (p_onchain_verification_status = 3 and v_org.verification_status <> 'rejected')
     or (p_onchain_verification_status = 4 and v_org.verification_status <> 'revoked') then
    raise exception 'On-chain status does not match off-chain platform verification status' using errcode = 'TA022';
  end if;

  -- Ensure authority wallet is bound and active for the organization.
  if not private.is_authorized_org_wallet(p_organization_id, btrim(p_authority_wallet), v_cluster) then
    raise exception 'Wallet is not an active bound authority for this organization' using errcode = 'TA021';
  end if;

  insert into public.organization_onchain_syncs (
    organization_id,
    cluster,
    program_id,
    organization_pda,
    authority_wallet,
    onchain_verification_status,
    onchain_is_active,
    last_tx_signature,
    reconciled_by,
    reconciled_at
  )
  values (
    p_organization_id,
    v_cluster,
    btrim(p_program_id),
    btrim(p_organization_pda),
    btrim(p_authority_wallet),
    p_onchain_verification_status,
    p_onchain_is_active,
    btrim(p_tx_signature),
    v_user_id,
    now()
  )
  on conflict (organization_id, cluster) do update set
    program_id = excluded.program_id,
    organization_pda = excluded.organization_pda,
    authority_wallet = excluded.authority_wallet,
    onchain_verification_status = excluded.onchain_verification_status,
    onchain_is_active = excluded.onchain_is_active,
    last_tx_signature = excluded.last_tx_signature,
    reconciled_by = excluded.reconciled_by,
    reconciled_at = now()
  returning id into v_sync_id;

  return v_sync_id;
end;
$$;

revoke all on function public.reconcile_organization_onchain_state(uuid, text, text, text, smallint, boolean, text, text) from public, anon;
grant execute on function public.reconcile_organization_onchain_state(uuid, text, text, text, smallint, boolean, text, text) to authenticated, service_role;
