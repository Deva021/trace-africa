-- Fix for T1.7 — wallet binding must prove ownership; on-chain sync must come from the chain.
--
-- approved-destructive: drops only the two vulnerable RPCs replaced below (no tables, no data).
--
-- Problems fixed:
--   1. bind_organization_wallet(uuid, text) never verified the Ed25519 signature, so any
--      Owner could bind any wallet by calling the RPC directly. Postgres cannot verify
--      Ed25519, so binding is now callable only by the trusted server (service_role),
--      which verifies the signature against the challenge stored in this database.
--   2. reconcile_organization_onchain_state(...) stored whatever chain values the caller
--      sent. It is now service_role-only: the server reads the OrganizationAccount from
--      Solana itself and records that.
--   3. Unlimited challenges per organization; one wallet active for several organizations.
--
-- Depends on 20261128200000_wallet_authority_onchain_reconciliation.sql.
-- New error codes: TA023 wallet already bound to another organization,
--                  TA024 too many open wallet challenges.

-- ---------------------------------------------------------------------------
-- 1. Binding: replace the client-callable RPC with a server-only one
-- ---------------------------------------------------------------------------
drop function public.bind_organization_wallet(uuid, text);

create function public.bind_organization_wallet(
  p_challenge_id uuid,
  p_signature text,
  p_acting_user_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_challenge public.organization_wallet_challenges%rowtype;
  v_sig text := btrim(coalesce(p_signature, ''));
  v_wallet_id uuid;
begin
  -- Only the server calls this, after verifying the Ed25519 signature over
  -- v_challenge.message with v_challenge.wallet_address. Re-check everything else here.
  if p_acting_user_id is null or p_challenge_id is null or v_sig !~ '^[1-9A-HJ-NP-Za-km-z]{64,88}$' then
    raise exception 'Invalid challenge, user or Base58 signature' using errcode = '22023';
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
  if v_challenge.requested_by <> p_acting_user_id
     or not exists (
       select 1 from public.organization_members m
       where m.organization_id = v_challenge.organization_id
         and m.user_id = p_acting_user_id
         and m.role = 'owner'
         and m.status = 'active'
     ) then
    raise exception 'Only the requesting active organization owner can complete wallet binding' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.organizations o
    where o.id = v_challenge.organization_id and o.lifecycle_status = 'active'
  ) then
    raise exception 'Organization must be active to bind a wallet' using errcode = 'TA008';
  end if;
  if exists (
    select 1 from public.organization_wallets w
    where w.wallet_address = v_challenge.wallet_address
      and w.cluster = v_challenge.cluster
      and w.authority_status = 'active'
      and w.organization_id <> v_challenge.organization_id
  ) then
    raise exception 'This wallet is already the active signer of another organization' using errcode = 'TA023';
  end if;

  update public.organization_wallet_challenges set used_at = now() where id = p_challenge_id;

  update public.organization_wallets
  set authority_status = 'revoked', revoked_at = now()
  where organization_id = v_challenge.organization_id
    and cluster = v_challenge.cluster
    and authority_status = 'active';

  insert into public.organization_wallets (
    organization_id, wallet_address, cluster, authority_status,
    verified_at, activated_at, bound_by, challenge_id, proof_signature
  )
  values (
    v_challenge.organization_id, v_challenge.wallet_address, v_challenge.cluster, 'active',
    now(), now(), p_acting_user_id, p_challenge_id, v_sig
  )
  returning id into v_wallet_id;

  return v_wallet_id;
end;
$$;

revoke all on function public.bind_organization_wallet(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.bind_organization_wallet(uuid, text, uuid) to service_role;

-- One active signer per wallet and cluster across all organizations (MVP: one org, one wallet).
create unique index organization_wallets_active_wallet_unique
  on public.organization_wallets (wallet_address, cluster)
  where authority_status = 'active';

-- ---------------------------------------------------------------------------
-- 2. Challenges: same contract, plus a limit on open challenges per organization
-- ---------------------------------------------------------------------------
create or replace function public.create_wallet_ownership_challenge(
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

  select * into v_org from public.organizations o where o.id = p_organization_id for update;
  if not found or v_org.lifecycle_status <> 'active' then
    raise exception 'Organization must be active to bind a wallet' using errcode = 'TA008';
  end if;
  if (
    select count(*) from public.organization_wallet_challenges c
    where c.organization_id = p_organization_id
      and c.used_at is null
      and c.created_at > now() - interval '1 hour'
  ) >= 5 then
    raise exception 'Too many open wallet challenges; wait or use an existing one' using errcode = 'TA024';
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
    organization_id, wallet_address, cluster, nonce, message, requested_by, expires_at
  )
  values (p_organization_id, v_wallet, v_cluster, v_nonce, v_message, v_user_id, v_expires)
  returning id into v_id;

  return query select v_id, v_nonce, v_message, v_expires;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Reconciliation: record what the chain says, written only by the server
-- ---------------------------------------------------------------------------
drop function public.reconcile_organization_onchain_state(uuid, text, text, text, smallint, boolean, text, text);

create function public.record_organization_onchain_state(
  p_organization_id uuid,
  p_cluster text,
  p_program_id text,
  p_organization_pda text,
  p_authority_wallet text,
  p_onchain_verification_status smallint,
  p_onchain_is_active boolean,
  p_last_tx_signature text,
  p_reconciled_by uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sync_id uuid;
begin
  -- The server read these values from the deployed program's OrganizationAccount.
  -- Mismatches with Supabase are recorded as-is (confirmed chain state wins) and
  -- surfaced by the app; they are not silently "fixed" here.
  if p_organization_id is null
     or lower(btrim(coalesce(p_cluster, ''))) not in ('devnet', 'testnet', 'mainnet-beta')
     or p_onchain_verification_status not between 0 and 4 then
    raise exception 'Invalid organization, cluster or status' using errcode = '22023';
  end if;
  if not exists (select 1 from public.organizations o where o.id = p_organization_id) then
    raise exception 'Organization not found' using errcode = '22023';
  end if;

  insert into public.organization_onchain_syncs (
    organization_id, cluster, program_id, organization_pda, authority_wallet,
    onchain_verification_status, onchain_is_active, last_tx_signature, reconciled_by, reconciled_at
  )
  values (
    p_organization_id, lower(btrim(p_cluster)), btrim(p_program_id), btrim(p_organization_pda),
    btrim(p_authority_wallet), p_onchain_verification_status, p_onchain_is_active,
    btrim(p_last_tx_signature), p_reconciled_by, now()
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

revoke all on function public.record_organization_onchain_state(uuid, text, text, text, text, smallint, boolean, text, uuid)
  from public, anon, authenticated;
grant execute on function public.record_organization_onchain_state(uuid, text, text, text, text, smallint, boolean, text, uuid)
  to service_role;
