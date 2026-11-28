-- T1.4 — Organization onboarding, invitations and membership administration
--
-- Forward-only. Depends on 20261128170000_identity_tenancy_foundation.sql.
-- Non-destructive: no table, column, row or function is removed.
--
-- What changes:
--   1. organization_invitations: pending invitations stored with a SHA-256 hash of a
--      256-bit random token (the plaintext token is returned once, never stored).
--   2. Direct client INSERTs into organization_members are closed. Owners could
--      previously insert any user id as an active member without that user's
--      consent. Memberships are now created only by:
--        * public.create_organization / create_organization_idempotent (first Owner)
--        * public.accept_organization_invitation (invitee's explicit acceptance)
--      Owner role/status changes through the existing column-scoped UPDATE policy are
--      unchanged.
--   3. Removed memberships are terminal (re-joining requires a new invitation).
--   4. Pending invitations issued by an Owner are revoked when that person stops
--      being an active Owner.
--   5. create_organization_idempotent: retry-safe wrapper around the existing
--      create_organization RPC, keyed by a per-form request id.
--   6. list_organization_members: co-member display names (and, for Owners, emails)
--      without opening profiles or auth.users to clients.
--
-- Error contract (SQLSTATE codes returned through PostgREST as error.code):
--   42501 not authenticated / not permitted   22023 invalid argument
--   TA001 invitation not found                TA002 invitation expired
--   TA003 invitation revoked / no longer valid
--   TA004 invitation already accepted         TA005 signed-in email does not match
--   TA006 email address not verified          TA007 already an active member
--   TA008 organization not active             TA009 owner invitation not confirmed
--   TA010 cannot invite yourself              TA011 too many open invitations
--   TA012 duplicate request conflict          TA013 invitation is not pending

-- pgcrypto is preinstalled in the `extensions` schema on Supabase; this is a no-op there.
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- organization_invitations
-- ---------------------------------------------------------------------------
create table public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text not null
    check (
      email = lower(btrim(email))
      and char_length(email) between 3 and 254
      and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    ),
  role public.organization_role not null,
  token_hash bytea not null check (octet_length(token_hash) = 32),
  invited_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_by uuid references public.profiles (id) on delete set null,
  revoked_at timestamptz,
  revoked_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint organization_invitations_token_hash_key unique (token_hash),
  constraint organization_invitations_expiry_window
    check (expires_at > created_at and expires_at <= created_at + interval '30 days'),
  constraint organization_invitations_single_outcome
    check (accepted_at is null or revoked_at is null),
  constraint organization_invitations_accepted_consistent
    check (accepted_by is null or accepted_at is not null),
  constraint organization_invitations_revoked_consistent
    check (revoked_by is null or revoked_at is not null)
);
comment on table public.organization_invitations is 'Pending/accepted/revoked organization invitations. Only token hashes are stored. Written exclusively by SECURITY DEFINER RPCs; Owners of the organization can read them.';

-- One open (not accepted, not revoked) invitation per organization and email.
-- Re-inviting supersedes (revokes) the previous open invitation.
create unique index organization_invitations_one_open
  on public.organization_invitations (organization_id, email)
  where accepted_at is null and revoked_at is null;
create index organization_invitations_org_idx on public.organization_invitations (organization_id, created_at desc);

create trigger organization_invitations_set_updated_at
  before update on public.organization_invitations
  for each row execute function private.set_updated_at();

-- Invitation identity is immutable and outcomes are terminal.
create function private.protect_invitation_state()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.organization_id <> old.organization_id
     or new.email <> old.email
     or new.role <> old.role
     or new.token_hash <> old.token_hash then
    raise exception 'Invitation identity cannot change; issue a new invitation instead'
      using errcode = 'P0001';
  end if;
  if (old.accepted_at is not null and new.accepted_at is distinct from old.accepted_at)
     or (old.revoked_at is not null and new.revoked_at is distinct from old.revoked_at) then
    raise exception 'An accepted or revoked invitation cannot change'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger organization_invitations_protect_state
  before update on public.organization_invitations
  for each row execute function private.protect_invitation_state();

-- ---------------------------------------------------------------------------
-- Idempotency ledger for organization creation (not exposed through the Data API)
-- ---------------------------------------------------------------------------
create table private.organization_creation_requests (
  user_id uuid not null references public.profiles (id) on delete cascade,
  request_id uuid not null,
  organization_id uuid references public.organizations (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, request_id)
);
comment on table private.organization_creation_requests is 'Maps (user, form request id) to the organization it created so retried or double submissions return the same organization.';
alter table private.organization_creation_requests enable row level security;
revoke all on table private.organization_creation_requests from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Membership hardening
-- ---------------------------------------------------------------------------

-- Close the direct-insert shortcut: an Owner must not add a user without consent.
revoke insert on table public.organization_members from authenticated;
revoke insert (organization_id, user_id, role) on public.organization_members from authenticated;
alter policy "organization_members: owners add members"
  on public.organization_members
  rename to "organization_members: no direct client inserts";
alter policy "organization_members: no direct client inserts"
  on public.organization_members
  with check (false);

-- Removed is terminal: reviving it would bypass the invitee's consent.
create function private.forbid_removed_membership_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'removed' and (new.status <> 'removed' or new.role <> old.role) then
    raise exception 'A removed membership cannot be changed; send a new invitation instead'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger organization_members_removed_is_terminal
  before update on public.organization_members
  for each row execute function private.forbid_removed_membership_change();

-- A person who stops being an active Owner can no longer have invitations outstanding.
create function private.revoke_invitations_of_former_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'owner' and old.status = 'active'
     and (new.role <> 'owner' or new.status <> 'active') then
    update public.organization_invitations i
       set revoked_at = now()
     where i.organization_id = new.organization_id
       and i.invited_by = new.user_id
       and i.accepted_at is null
       and i.revoked_at is null;
  end if;
  return null;
end;
$$;

create trigger organization_members_revoke_former_owner_invitations
  after update on public.organization_members
  for each row execute function private.revoke_invitations_of_former_owner();

revoke all on function
  private.protect_invitation_state(),
  private.forbid_removed_membership_change(),
  private.revoke_invitations_of_former_owner()
from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RPC: create an organization once per (user, request id)
-- ---------------------------------------------------------------------------
create function public.create_organization_idempotent(
  p_request_id uuid,
  p_name text,
  p_legal_name text default null,
  p_country_code text default null,
  p_registration_number text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_organization_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_request_id is null then
    raise exception 'A request id is required' using errcode = '22023';
  end if;

  -- A concurrent duplicate blocks here until the first transaction finishes,
  -- then falls through to the lookup below.
  insert into private.organization_creation_requests (user_id, request_id)
  values (v_user_id, p_request_id)
  on conflict (user_id, request_id) do nothing;

  if not found then
    select r.organization_id into v_organization_id
    from private.organization_creation_requests r
    where r.user_id = v_user_id and r.request_id = p_request_id;
    if v_organization_id is null then
      raise exception 'This request was already used' using errcode = 'TA012';
    end if;
    return v_organization_id;
  end if;

  v_organization_id := public.create_organization(p_name, p_legal_name, p_country_code, p_registration_number);

  update private.organization_creation_requests r
     set organization_id = v_organization_id
   where r.user_id = v_user_id and r.request_id = p_request_id;

  return v_organization_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: Owner issues an invitation. Returns the plaintext token exactly once.
-- ---------------------------------------------------------------------------
create function public.create_organization_invitation(
  p_organization_id uuid,
  p_email text,
  p_role public.organization_role,
  p_confirm_owner boolean default false
)
returns table (invitation_id uuid, invitation_token text, invitation_expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_lifecycle public.organization_lifecycle_status;
  v_caller_email text;
  v_open_count integer;
  v_token text;
  v_id uuid;
  v_expires_at timestamptz := now() + interval '7 days';
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_organization_id is null
     or not private.has_org_role(p_organization_id, array['owner']::public.organization_role[]) then
    raise exception 'Only an active owner of this organization can invite members' using errcode = '42501';
  end if;

  -- Serialize invitation changes per organization (same lock as last-owner protection).
  select o.lifecycle_status into v_lifecycle
  from public.organizations o
  where o.id = p_organization_id
  for update;
  if v_lifecycle is distinct from 'active' then
    raise exception 'This organization is not active' using errcode = 'TA008';
  end if;

  if p_role is null then
    raise exception 'A role is required' using errcode = '22023';
  end if;
  if p_role = 'owner' and coalesce(p_confirm_owner, false) is not true then
    raise exception 'Inviting an owner requires explicit confirmation' using errcode = 'TA009';
  end if;
  if char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'A valid email address is required' using errcode = '22023';
  end if;

  select lower(u.email) into v_caller_email from auth.users u where u.id = v_user_id;
  if v_caller_email = v_email then
    raise exception 'You cannot invite yourself' using errcode = 'TA010';
  end if;

  select count(*) into v_open_count
  from public.organization_invitations i
  where i.organization_id = p_organization_id
    and i.accepted_at is null
    and i.revoked_at is null
    and i.expires_at > now();
  if v_open_count >= 100 then
    raise exception 'Too many open invitations; revoke some first' using errcode = 'TA011';
  end if;

  -- Re-inviting the same address supersedes its previous open invitation.
  update public.organization_invitations i
     set revoked_at = now(), revoked_by = v_user_id
   where i.organization_id = p_organization_id
     and i.email = v_email
     and i.accepted_at is null
     and i.revoked_at is null;

  -- 256 bits from a CSPRNG, base64url without padding (43 characters).
  v_token := translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');

  insert into public.organization_invitations (organization_id, email, role, token_hash, invited_by, expires_at)
  values (p_organization_id, v_email, p_role, sha256(convert_to(v_token, 'UTF8')), v_user_id, v_expires_at)
  returning id into v_id;

  return query select v_id, v_token, v_expires_at;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: Owner revokes a pending invitation of their organization.
-- ---------------------------------------------------------------------------
create function public.revoke_organization_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_organization_id uuid;
  v_accepted_at timestamptz;
  v_revoked_at timestamptz;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select i.organization_id into v_organization_id
  from public.organization_invitations i
  where i.id = p_invitation_id;
  -- Same error for "missing" and "not yours" so invitation ids cannot be probed.
  if v_organization_id is null
     or not private.has_org_role(v_organization_id, array['owner']::public.organization_role[]) then
    raise exception 'Invitation not found' using errcode = '42501';
  end if;

  perform 1 from public.organizations o where o.id = v_organization_id for update;

  select i.accepted_at, i.revoked_at into v_accepted_at, v_revoked_at
  from public.organization_invitations i
  where i.id = p_invitation_id
  for update;
  if v_accepted_at is not null or v_revoked_at is not null then
    raise exception 'Only pending invitations can be revoked' using errcode = 'TA013';
  end if;

  update public.organization_invitations i
     set revoked_at = now(), revoked_by = v_user_id
   where i.id = p_invitation_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: describe an invitation to the signed-in invitee (no membership change).
-- Organization details are only disclosed to the addressed, verified email.
-- invitation_status: not_found | email_unverified | email_mismatch | revoked |
--   accepted | expired | organization_unavailable | already_member | pending
-- ---------------------------------------------------------------------------
create function public.preview_organization_invitation(p_token text)
returns table (
  organization_id uuid,
  organization_name text,
  invited_role public.organization_role,
  invitation_expires_at timestamptz,
  invitation_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_email text;
  v_confirmed_at timestamptz;
  v_invitation public.organization_invitations%rowtype;
  v_org_name text;
  v_org_lifecycle public.organization_lifecycle_status;
  v_status text;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then
    return query select null::uuid, null::text, null::public.organization_role, null::timestamptz, 'not_found'::text;
    return;
  end if;

  select * into v_invitation
  from public.organization_invitations i
  where i.token_hash = sha256(convert_to(p_token, 'UTF8'));
  if not found then
    return query select null::uuid, null::text, null::public.organization_role, null::timestamptz, 'not_found'::text;
    return;
  end if;

  select lower(u.email), u.email_confirmed_at into v_email, v_confirmed_at
  from auth.users u where u.id = v_user_id;
  if v_confirmed_at is null then
    return query select null::uuid, null::text, null::public.organization_role, null::timestamptz, 'email_unverified'::text;
    return;
  end if;
  if v_email is distinct from v_invitation.email then
    return query select null::uuid, null::text, null::public.organization_role, null::timestamptz, 'email_mismatch'::text;
    return;
  end if;

  select o.name, o.lifecycle_status into v_org_name, v_org_lifecycle
  from public.organizations o where o.id = v_invitation.organization_id;

  v_status := case
    when v_invitation.revoked_at is not null then 'revoked'
    when v_invitation.accepted_at is not null then 'accepted'
    when v_invitation.expires_at <= now() then 'expired'
    when v_org_lifecycle is distinct from 'active' then 'organization_unavailable'
    when exists (
      select 1 from public.organization_members m
      where m.organization_id = v_invitation.organization_id
        and m.user_id = v_user_id
        and m.status = 'active'
    ) then 'already_member'
    else 'pending'
  end;

  return query select v_invitation.organization_id, v_org_name, v_invitation.role, v_invitation.expires_at, v_status;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: invitee accepts. Identity comes only from auth.uid(); the email checked is
-- the verified address stored in auth.users, never a client-supplied value.
-- Atomic and replay-safe: the invitation row is locked, and accepted_at is set in
-- the same transaction that creates/activates the membership.
-- ---------------------------------------------------------------------------
create function public.accept_organization_invitation(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_email text;
  v_confirmed_at timestamptz;
  v_hash bytea;
  v_organization_id uuid;
  v_invitation public.organization_invitations%rowtype;
  v_lifecycle public.organization_lifecycle_status;
  v_membership_id uuid;
  v_membership_status public.membership_status;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'Invitation not found' using errcode = 'TA001';
  end if;
  v_hash := sha256(convert_to(p_token, 'UTF8'));

  select i.organization_id into v_organization_id
  from public.organization_invitations i
  where i.token_hash = v_hash;
  if v_organization_id is null then
    raise exception 'Invitation not found' using errcode = 'TA001';
  end if;

  -- Lock order: organization, then invitation (same as issue/revoke) to avoid deadlocks.
  select o.lifecycle_status into v_lifecycle
  from public.organizations o
  where o.id = v_organization_id
  for update;

  select * into v_invitation
  from public.organization_invitations i
  where i.token_hash = v_hash
  for update;
  if not found then
    raise exception 'Invitation not found' using errcode = 'TA001';
  end if;

  select lower(u.email), u.email_confirmed_at into v_email, v_confirmed_at
  from auth.users u where u.id = v_user_id;

  if v_confirmed_at is null then
    raise exception 'Verify your email address before accepting invitations' using errcode = 'TA006';
  end if;
  if v_email is distinct from v_invitation.email then
    raise exception 'This invitation was issued for a different email address' using errcode = 'TA005';
  end if;
  if v_invitation.revoked_at is not null then
    raise exception 'This invitation was revoked' using errcode = 'TA003';
  end if;
  if v_invitation.accepted_at is not null then
    raise exception 'This invitation was already accepted' using errcode = 'TA004';
  end if;
  if v_invitation.expires_at <= now() then
    raise exception 'This invitation has expired' using errcode = 'TA002';
  end if;
  if v_lifecycle is distinct from 'active' then
    raise exception 'This organization is not active' using errcode = 'TA008';
  end if;
  -- The issuing Owner must still be an active Owner (defense in depth; their open
  -- invitations are also revoked by trigger when they lose the role).
  if v_invitation.invited_by is null
     or not exists (
       select 1 from public.organization_members m
       where m.organization_id = v_organization_id
         and m.user_id = v_invitation.invited_by
         and m.role = 'owner'
         and m.status = 'active'
     ) then
    raise exception 'This invitation is no longer valid' using errcode = 'TA003';
  end if;

  select m.id, m.status into v_membership_id, v_membership_status
  from public.organization_members m
  where m.organization_id = v_organization_id
    and m.user_id = v_user_id
    and m.status in ('active', 'suspended')
  for update;

  if v_membership_status = 'active' then
    raise exception 'You are already a member of this organization' using errcode = 'TA007';
  elsif v_membership_status = 'suspended' then
    -- A new Owner invitation, accepted by the member, re-activates a suspension.
    update public.organization_members m
       set role = v_invitation.role, status = 'active'
     where m.id = v_membership_id;
  else
    insert into public.organization_members (organization_id, user_id, role, status, invited_by)
    values (v_organization_id, v_user_id, v_invitation.role, 'active', v_invitation.invited_by);
  end if;

  update public.organization_invitations i
     set accepted_at = now(), accepted_by = v_user_id
   where i.id = v_invitation.id;

  return v_organization_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: members of an organization with display names, for its active members.
-- Owners additionally see suspended members and member emails; other members see
-- only active members and only their own email. Non-members get no rows.
-- ---------------------------------------------------------------------------
create function public.list_organization_members(p_organization_id uuid)
returns table (
  membership_id uuid,
  user_id uuid,
  display_name text,
  email text,
  member_role public.organization_role,
  member_status public.membership_status,
  joined_at timestamptz,
  is_self boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with caller as (
    select
      (select auth.uid()) as id,
      private.is_org_member(p_organization_id) as is_member,
      private.has_org_role(p_organization_id, array['owner']::public.organization_role[]) as is_owner
  )
  select
    m.id,
    m.user_id,
    p.display_name,
    case when c.is_owner or m.user_id = c.id then u.email::text end,
    m.role,
    m.status,
    m.created_at,
    m.user_id = c.id
  from public.organization_members m
  cross join caller c
  join public.profiles p on p.id = m.user_id
  left join auth.users u on u.id = m.user_id
  where c.is_member
    and m.organization_id = p_organization_id
    and (m.status = 'active' or (m.status = 'suspended' and c.is_owner))
  order by
    case m.role when 'owner' then 0 when 'editor' then 1 else 2 end,
    m.created_at;
$$;

revoke all on function
  public.create_organization_idempotent(uuid, text, text, text, text),
  public.create_organization_invitation(uuid, text, public.organization_role, boolean),
  public.revoke_organization_invitation(uuid),
  public.preview_organization_invitation(text),
  public.accept_organization_invitation(text),
  public.list_organization_members(uuid)
from public, anon;

grant execute on function
  public.create_organization_idempotent(uuid, text, text, text, text),
  public.create_organization_invitation(uuid, text, public.organization_role, boolean),
  public.revoke_organization_invitation(uuid),
  public.preview_organization_invitation(text),
  public.accept_organization_invitation(text),
  public.list_organization_members(uuid)
to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- organization_invitations privileges and RLS
-- ---------------------------------------------------------------------------
revoke all on table public.organization_invitations from anon, authenticated;
grant all on table public.organization_invitations to service_role;
-- token_hash is deliberately not readable by clients.
grant select (
  id, organization_id, email, role, invited_by, created_at, expires_at,
  accepted_at, accepted_by, revoked_at, revoked_by, updated_at
) on public.organization_invitations to authenticated;

alter table public.organization_invitations enable row level security;

create policy "organization_invitations: owners read"
  on public.organization_invitations for select to authenticated
  using (private.has_org_role(organization_id, array['owner']::public.organization_role[]));
