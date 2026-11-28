-- T1.3 — Identity and tenancy foundation
--
-- Creates: profiles, organizations, organization_members, organization_wallets,
-- organization_verifications, platform_admins; authorization helpers; RLS policies;
-- the create_organization() RPC used by organization onboarding (T1.4).
--
-- Non-destructive: only creates new objects and back-fills missing profiles.
-- Security model:
--   * Every table has RLS enabled and is default-deny.
--   * Client roles get table privileges column-by-column; privileged columns
--     (verification/lifecycle status, roles of other tenants, wallet authority,
--     review decisions, platform admin rows) are not writable by anon/authenticated.
--   * Authorization helpers live in the non-exposed `private` schema, run as
--     SECURITY DEFINER with an empty search_path, and only answer questions about
--     the calling user (auth.uid()). They avoid RLS recursion on organization_members.

-- ---------------------------------------------------------------------------
-- Private schema for helpers (not exposed through the Data API)
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Enumerated types
-- ---------------------------------------------------------------------------
create type public.organization_role as enum ('owner', 'editor', 'viewer');
create type public.membership_status as enum ('active', 'suspended', 'removed');
create type public.organization_verification_status as enum ('unverified', 'pending', 'verified', 'rejected', 'revoked');
create type public.organization_lifecycle_status as enum ('active', 'suspended', 'closed');
create type public.wallet_authority_status as enum ('pending', 'active', 'revoked');
create type public.verification_request_status as enum ('submitted', 'under_review', 'approved', 'rejected', 'withdrawn');

-- ---------------------------------------------------------------------------
-- Shared trigger: maintain updated_at
-- ---------------------------------------------------------------------------
create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles: one row per auth.users identity
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.profiles is 'TraceAfrica application user. Holds no authorization data; roles live in organization_members and platform_admins.';

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- Create a profile for every new auth user. SECURITY DEFINER is required because
-- the trigger fires as the auth service role; it writes only the new user's own row
-- and copies only a length-limited, non-privileged display name from metadata.
create function private.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), 120), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger traceafrica_on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_auth_user();

-- Back-fill profiles for any accounts created before this migration.
insert into public.profiles (id)
select u.id from auth.users u
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- organizations
-- ---------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 200),
  legal_name text check (legal_name is null or char_length(btrim(legal_name)) between 2 and 300),
  country_code text check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  registration_number text check (registration_number is null or char_length(btrim(registration_number)) between 1 and 100),
  verification_status public.organization_verification_status not null default 'unverified',
  verified_at timestamptz,
  lifecycle_status public.organization_lifecycle_status not null default 'active',
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organizations_verified_at_consistent
    check ((verification_status = 'verified') = (verified_at is not null))
);
comment on table public.organizations is 'Participating business. verification_status and lifecycle_status are platform-controlled (T1.5) and not client-writable.';

create trigger organizations_set_updated_at
  before update on public.organizations
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- organization_members: user <-> organization with one role per membership
-- ---------------------------------------------------------------------------
create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.organization_role not null,
  status public.membership_status not null default 'active',
  invited_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.organization_members is 'Tenant membership. Inserts/role changes only by an active Owner of the same organization; at least one active Owner is always kept.';

-- At most one current (active or suspended) membership per user and organization.
create unique index organization_members_one_current_per_user
  on public.organization_members (organization_id, user_id)
  where status in ('active', 'suspended');
create index organization_members_user_idx on public.organization_members (user_id) where status = 'active';
create index organization_members_org_idx on public.organization_members (organization_id) where status = 'active';

create trigger organization_members_set_updated_at
  before update on public.organization_members
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- organization_wallets: public Solana authority wallet (no keys, ever)
-- ---------------------------------------------------------------------------
create table public.organization_wallets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  wallet_address text not null check (wallet_address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  cluster text not null default 'devnet' check (cluster in ('devnet', 'testnet', 'mainnet-beta')),
  authority_status public.wallet_authority_status not null default 'pending',
  verified_at timestamptz,
  activated_at timestamptz,
  revoked_at timestamptz,
  bound_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organization_wallets_active_is_verified
    check (authority_status <> 'active' or (verified_at is not null and activated_at is not null)),
  constraint organization_wallets_revoked_has_time
    check (authority_status <> 'revoked' or revoked_at is not null)
);
comment on table public.organization_wallets is 'Public address of an organization''s designated signing wallet. Written only by trusted server code after signature verification (T1.6). Never store private keys or seeds.';

-- MVP: one active authority wallet per organization and cluster.
create unique index organization_wallets_one_active
  on public.organization_wallets (organization_id, cluster)
  where authority_status = 'active';
create index organization_wallets_org_idx on public.organization_wallets (organization_id);

create trigger organization_wallets_set_updated_at
  before update on public.organization_wallets
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- organization_verifications: submissions and review history
-- ---------------------------------------------------------------------------
create table public.organization_verifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  status public.verification_request_status not null default 'submitted',
  submission_notes text check (submission_notes is null or char_length(submission_notes) <= 4000),
  submitted_by uuid references public.profiles (id) on delete set null default auth.uid(),
  submitted_at timestamptz not null default now(),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_reason text check (review_reason is null or char_length(review_reason) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organization_verifications_decision_recorded
    check (status not in ('approved', 'rejected') or (reviewed_at is not null and review_reason is not null))
);
comment on table public.organization_verifications is 'Verification requests. Evidence files live in the organization-evidence bucket under <organization_id>/verification/. Decisions are recorded by platform admins (T1.5), never by the organization.';

-- At most one open request per organization.
create unique index organization_verifications_one_open
  on public.organization_verifications (organization_id)
  where status in ('submitted', 'under_review');
create index organization_verifications_org_idx on public.organization_verifications (organization_id);

create trigger organization_verifications_set_updated_at
  before update on public.organization_verifications
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- platform_admins: explicit, non-self-assignable platform authority
-- ---------------------------------------------------------------------------
create table public.platform_admins (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  granted_by uuid references public.profiles (id) on delete set null,
  granted_at timestamptz not null default now(),
  grant_reason text not null check (char_length(btrim(grant_reason)) between 3 and 500),
  revoked_at timestamptz
);
comment on table public.platform_admins is 'Platform administrators. No client role can insert, update or delete; provisioned only by the migration owner/service role with a recorded reason.';

-- ---------------------------------------------------------------------------
-- Authorization helpers (caller-scoped, SECURITY DEFINER to avoid RLS recursion)
-- ---------------------------------------------------------------------------
create function private.is_org_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_organization_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
  );
$$;

create function private.has_org_role(p_organization_id uuid, p_roles public.organization_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_organization_id
      and m.user_id = (select auth.uid())
      and m.status = 'active'
      and m.role = any (p_roles)
  );
$$;

create function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_admins a
    where a.user_id = (select auth.uid())
      and a.revoked_at is null
  );
$$;

-- Keep at least one active Owner per organization; serialize per organization.
create function private.protect_last_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'owner' and old.status = 'active'
     and (new.role <> 'owner' or new.status <> 'active') then
    perform 1 from public.organizations o where o.id = old.organization_id for update;
    if not exists (
      select 1
      from public.organization_members m
      where m.organization_id = old.organization_id
        and m.id <> old.id
        and m.role = 'owner'
        and m.status = 'active'
    ) then
      raise exception 'An organization must keep at least one active owner'
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

create trigger organization_members_protect_last_owner
  before update on public.organization_members
  for each row execute function private.protect_last_owner();

-- Membership identity is immutable; change role/status or add a new membership instead.
create function private.forbid_membership_identity_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.organization_id <> old.organization_id or new.user_id <> old.user_id then
    raise exception 'organization_id and user_id of a membership cannot change'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger organization_members_identity_immutable
  before update on public.organization_members
  for each row execute function private.forbid_membership_identity_change();

revoke all on function
  private.set_updated_at(),
  private.handle_new_auth_user(),
  private.is_org_member(uuid),
  private.has_org_role(uuid, public.organization_role[]),
  private.is_platform_admin(),
  private.protect_last_owner(),
  private.forbid_membership_identity_change()
from public, anon, authenticated;

grant execute on function
  private.is_org_member(uuid),
  private.has_org_role(uuid, public.organization_role[]),
  private.is_platform_admin()
to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RPC: create an organization and make the caller its first Owner (atomic).
-- This is the only client path that creates organizations or Owner memberships
-- without an existing Owner. New organizations always start unverified.
-- ---------------------------------------------------------------------------
create function public.create_organization(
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

  if not exists (select 1 from public.profiles p where p.id = v_user_id) then
    raise exception 'Profile not found for current user' using errcode = '42501';
  end if;

  insert into public.organizations (name, legal_name, country_code, registration_number, created_by)
  values (
    btrim(p_name),
    nullif(btrim(p_legal_name), ''),
    nullif(upper(btrim(p_country_code)), ''),
    nullif(btrim(p_registration_number), ''),
    v_user_id
  )
  returning id into v_organization_id;

  insert into public.organization_members (organization_id, user_id, role, status, invited_by)
  values (v_organization_id, v_user_id, 'owner', 'active', null);

  return v_organization_id;
end;
$$;

revoke all on function public.create_organization(text, text, text, text) from public, anon;
grant execute on function public.create_organization(text, text, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Table privileges: least privilege, column-scoped writes
-- ---------------------------------------------------------------------------
revoke all on table
  public.profiles,
  public.organizations,
  public.organization_members,
  public.organization_wallets,
  public.organization_verifications,
  public.platform_admins
from anon, authenticated;

grant all on table
  public.profiles,
  public.organizations,
  public.organization_members,
  public.organization_wallets,
  public.organization_verifications,
  public.platform_admins
to service_role;

grant select on table
  public.profiles,
  public.organizations,
  public.organization_members,
  public.organization_wallets,
  public.organization_verifications,
  public.platform_admins
to authenticated;

grant update (display_name) on public.profiles to authenticated;
grant update (name, legal_name, country_code, registration_number) on public.organizations to authenticated;
grant insert (organization_id, user_id, role) on public.organization_members to authenticated;
grant update (role, status) on public.organization_members to authenticated;
grant insert (organization_id, submission_notes) on public.organization_verifications to authenticated;
-- organization_wallets and platform_admins: no client writes at all.

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.organization_wallets enable row level security;
alter table public.organization_verifications enable row level security;
alter table public.platform_admins enable row level security;

-- profiles
create policy "profiles: read own"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

create policy "profiles: update own"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- organizations
create policy "organizations: members and platform admins read"
  on public.organizations for select to authenticated
  using (private.is_org_member(id) or private.is_platform_admin());

create policy "organizations: owners update profile fields"
  on public.organizations for update to authenticated
  using (private.has_org_role(id, array['owner']::public.organization_role[]))
  with check (private.has_org_role(id, array['owner']::public.organization_role[]));

-- organization_members
create policy "organization_members: members, self and platform admins read"
  on public.organization_members for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.is_org_member(organization_id)
    or private.is_platform_admin()
  );

create policy "organization_members: owners add members"
  on public.organization_members for insert to authenticated
  with check (
    private.has_org_role(organization_id, array['owner']::public.organization_role[])
    and status = 'active'
  );

create policy "organization_members: owners change role or status"
  on public.organization_members for update to authenticated
  using (private.has_org_role(organization_id, array['owner']::public.organization_role[]))
  with check (private.has_org_role(organization_id, array['owner']::public.organization_role[]));

-- organization_wallets
create policy "organization_wallets: members and platform admins read"
  on public.organization_wallets for select to authenticated
  using (private.is_org_member(organization_id) or private.is_platform_admin());

-- organization_verifications
create policy "organization_verifications: members and platform admins read"
  on public.organization_verifications for select to authenticated
  using (private.is_org_member(organization_id) or private.is_platform_admin());

create policy "organization_verifications: owners submit"
  on public.organization_verifications for insert to authenticated
  with check (
    private.has_org_role(organization_id, array['owner']::public.organization_role[])
    and status = 'submitted'
    and submitted_by = (select auth.uid())
    and reviewed_by is null
    and reviewed_at is null
    and review_reason is null
  );

-- platform_admins
create policy "platform_admins: self and platform admins read"
  on public.platform_admins for select to authenticated
  using (user_id = (select auth.uid()) or private.is_platform_admin());
