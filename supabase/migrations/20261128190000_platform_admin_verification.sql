-- T1.5 — Platform admin and organization verification
--
-- Forward-only. Depends on 20261128170000_identity_tenancy_foundation.sql and
-- 20261128170100_organization_evidence_storage.sql.
-- Non-destructive: no table, column, row or function is removed.
--
-- What changes:
--   1. organization_verification_evidence: links immutable storage evidence objects
--      (<organization_id>/verification/<file>) to organization_verifications rows,
--      validated against storage.objects on submission.
--   2. admin_audit_logs: append-only log of all platform admin verification and
--      lifecycle decisions (actor, action, target org/request, status delta, reason,
--      timestamp). Readable only by active platform_admins; never client-writable.
--   3. submit_organization_verification / withdraw_organization_verification RPCs:
--      active Owners submit verification requests + evidence and transition org
--      status to `pending` atomically.
--   4. admin_review_organization_verification / admin_revoke_organization_verification /
--      admin_set_organization_lifecycle / admin_list_audit_logs /
--      list_organization_verification_history RPCs: platform-admin-only review with
--      mandatory reason, anti-self-approval checks, and audit logging.
--
-- Error codes:
--   42501 not authenticated / not permitted
--   22023 invalid argument (e.g. missing/short review reason)
--   TA008 organization is not active
--   TA014 already verified or open verification request already exists
--   TA015 evidence descriptor invalid or file missing in storage
--   TA016 self-approval / conflict of interest (admin belongs to or submitted org)
--   TA017 invalid verification state transition
--   TA018 invalid lifecycle state transition

create type public.admin_audit_action as enum (
  'verification_start_review',
  'verification_approve',
  'verification_reject',
  'verification_revoke',
  'organization_suspend',
  'organization_reactivate'
);

-- ---------------------------------------------------------------------------
-- organization_verification_evidence: verified attachment metadata per request
-- ---------------------------------------------------------------------------
create table public.organization_verification_evidence (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  verification_id uuid not null references public.organization_verifications (id) on delete cascade,
  storage_path text not null,
  file_name text not null check (char_length(btrim(file_name)) between 1 and 255),
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  byte_size bigint not null check (byte_size > 0 and byte_size <= 10485760),
  uploaded_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint organization_verification_evidence_unique_path unique (verification_id, storage_path),
  constraint organization_verification_evidence_path_matches_org
    check (
      storage_path like (organization_id::text || '/verification/%')
      and position('..' in storage_path) = 0
    )
);
comment on table public.organization_verification_evidence is 'Immutable evidence references attached to an organization_verifications request. Written only by submit_organization_verification() after verifying storage.objects.';

create index organization_verification_evidence_req_idx
  on public.organization_verification_evidence (verification_id, created_at);
create index organization_verification_evidence_org_idx
  on public.organization_verification_evidence (organization_id, created_at desc);

-- ---------------------------------------------------------------------------
-- admin_audit_logs: immutable, append-only platform administration log
-- ---------------------------------------------------------------------------
create table public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null references public.profiles (id) on delete restrict,
  action public.admin_audit_action not null,
  target_organization_id uuid not null references public.organizations (id) on delete cascade,
  target_verification_id uuid references public.organization_verifications (id) on delete set null,
  previous_verification_status public.organization_verification_status,
  new_verification_status public.organization_verification_status,
  previous_lifecycle_status public.organization_lifecycle_status,
  new_lifecycle_status public.organization_lifecycle_status,
  reason text not null check (char_length(btrim(reason)) between 5 and 4000),
  created_at timestamptz not null default now()
);
comment on table public.admin_audit_logs is 'Append-only audit trail for platform administrator verification and lifecycle decisions. Readable only by active platform_admins; never directly writable by clients.';

create index admin_audit_logs_created_idx on public.admin_audit_logs (created_at desc);
create index admin_audit_logs_org_idx on public.admin_audit_logs (target_organization_id, created_at desc);

create function private.forbid_admin_audit_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Admin audit logs are append-only and cannot be modified or removed'
    using errcode = 'P0001';
end;
$$;

create trigger admin_audit_logs_immutable
  before update or delete on public.admin_audit_logs
  for each row execute function private.forbid_admin_audit_mutation();

revoke all on function private.forbid_admin_audit_mutation() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Privileges & Row Level Security for new tables
-- ---------------------------------------------------------------------------
revoke all on table
  public.organization_verification_evidence,
  public.admin_audit_logs
from anon, authenticated;

grant all on table
  public.organization_verification_evidence,
  public.admin_audit_logs
to service_role;

grant select on table
  public.organization_verification_evidence,
  public.admin_audit_logs
to authenticated;

alter table public.organization_verification_evidence enable row level security;
alter table public.admin_audit_logs enable row level security;

create policy "organization_verification_evidence: members and platform admins read"
  on public.organization_verification_evidence for select to authenticated
  using (private.is_org_member(organization_id) or private.is_platform_admin());

create policy "admin_audit_logs: only platform admins read"
  on public.admin_audit_logs for select to authenticated
  using (private.is_platform_admin());

-- ---------------------------------------------------------------------------
-- RPC: Owner submits an organization verification request with evidence
-- ---------------------------------------------------------------------------
create function public.submit_organization_verification(
  p_organization_id uuid,
  p_submission_notes text default null,
  p_evidence jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_org public.organizations%rowtype;
  v_notes text := nullif(btrim(coalesce(p_submission_notes, '')), '');
  v_verification_id uuid;
  v_item jsonb;
  v_path text;
  v_file_name text;
  v_mime_type text;
  v_byte_size bigint;
  v_count integer := 0;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_organization_id is null
     or not private.has_org_role(p_organization_id, array['owner']::public.organization_role[]) then
    raise exception 'Only an active owner of this organization can submit verification' using errcode = '42501';
  end if;
  if v_notes is not null and char_length(v_notes) > 4000 then
    raise exception 'Submission notes are too long' using errcode = '22023';
  end if;
  if p_evidence is null or jsonb_typeof(p_evidence) <> 'array' then
    raise exception 'Evidence list must be an array' using errcode = 'TA015';
  end if;
  if jsonb_array_length(p_evidence) > 5 then
    raise exception 'Attach at most 5 evidence documents per request' using errcode = 'TA015';
  end if;

  select * into v_org
  from public.organizations o
  where o.id = p_organization_id
  for update;

  if not found then
    raise exception 'Organization not found' using errcode = '42501';
  end if;
  if v_org.lifecycle_status <> 'active' then
    raise exception 'Only active organizations can request verification' using errcode = 'TA008';
  end if;
  if v_org.verification_status = 'verified' then
    raise exception 'This organization is already platform-verified' using errcode = 'TA014';
  end if;
  if exists (
    select 1 from public.organization_verifications v
    where v.organization_id = p_organization_id
      and v.status in ('submitted', 'under_review')
  ) then
    raise exception 'An open verification request already exists for this organization' using errcode = 'TA014';
  end if;

  insert into public.organization_verifications (
    organization_id,
    status,
    submission_notes,
    submitted_by
  )
  values (
    p_organization_id,
    'submitted',
    v_notes,
    v_user_id
  )
  returning id into v_verification_id;

  for v_item in select value from jsonb_array_elements(p_evidence) loop
    v_count := v_count + 1;
    v_path := btrim(coalesce(v_item ->> 'storage_path', ''));
    v_file_name := btrim(coalesce(v_item ->> 'file_name', ''));
    v_mime_type := lower(btrim(coalesce(v_item ->> 'mime_type', '')));
    begin
      v_byte_size := (v_item ->> 'byte_size')::bigint;
    exception when others then
      raise exception 'Invalid evidence file size' using errcode = 'TA015';
    end;

    if v_path = ''
       or position('..' in v_path) > 0
       or v_path !~ ('^' || p_organization_id::text || '/verification/[^/\\]+$')
       or char_length(v_file_name) < 1 or char_length(v_file_name) > 255
       or v_mime_type not in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')
       or v_byte_size is null or v_byte_size <= 0 or v_byte_size > 10485760 then
      raise exception 'Invalid evidence descriptor' using errcode = 'TA015';
    end if;

    if not exists (
      select 1 from storage.objects obj
      where obj.bucket_id = 'organization-evidence'
        and obj.name = v_path
    ) then
      raise exception 'Evidence file was not found in private storage' using errcode = 'TA015';
    end if;

    insert into public.organization_verification_evidence (
      organization_id,
      verification_id,
      storage_path,
      file_name,
      mime_type,
      byte_size,
      uploaded_by
    )
    values (
      p_organization_id,
      v_verification_id,
      v_path,
      v_file_name,
      v_mime_type,
      v_byte_size,
      v_user_id
    );
  end loop;

  update public.organizations o
     set verification_status = 'pending',
         verified_at = null
   where o.id = p_organization_id;

  return v_verification_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: Owner withdraws a submitted (not yet reviewed) verification request
-- ---------------------------------------------------------------------------
create function public.withdraw_organization_verification(p_verification_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_ver public.organization_verifications%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into v_ver
  from public.organization_verifications v
  where v.id = p_verification_id
  for update;

  if not found
     or not private.has_org_role(v_ver.organization_id, array['owner']::public.organization_role[]) then
    raise exception 'Verification request not found' using errcode = '42501';
  end if;

  if v_ver.status <> 'submitted' then
    raise exception 'Only newly submitted requests can be withdrawn' using errcode = 'TA017';
  end if;

  perform 1 from public.organizations o where o.id = v_ver.organization_id for update;

  update public.organization_verifications v
     set status = 'withdrawn'
   where v.id = v_ver.id;

  update public.organizations o
     set verification_status = 'unverified',
         verified_at = null
   where o.id = v_ver.organization_id
     and o.verification_status = 'pending';
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: Platform admin starts review / approves / rejects a verification request
-- ---------------------------------------------------------------------------
create function public.admin_review_organization_verification(
  p_verification_id uuid,
  p_decision text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid := (select auth.uid());
  v_ver public.organization_verifications%rowtype;
  v_org public.organizations%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_action public.admin_audit_action;
  v_new_ver_status public.verification_request_status;
  v_new_org_status public.organization_verification_status;
  v_new_verified_at timestamptz;
begin
  if v_admin_id is null or not private.is_platform_admin() then
    raise exception 'Platform administrator privileges required' using errcode = '42501';
  end if;

  if p_decision not in ('start_review', 'approve', 'reject') then
    raise exception 'Unsupported verification decision' using errcode = '22023';
  end if;

  if p_decision in ('approve', 'reject') and char_length(v_reason) < 5 then
    raise exception 'Provide a review reason of at least 5 characters' using errcode = '22023';
  end if;
  if p_decision = 'start_review' and v_reason = '' then
    v_reason := 'Marked under review by platform administrator';
  end if;
  if char_length(v_reason) > 4000 then
    raise exception 'Review reason is too long' using errcode = '22023';
  end if;

  select * into v_ver
  from public.organization_verifications v
  where v.id = p_verification_id
  for update;

  if not found then
    raise exception 'Verification request not found' using errcode = 'TA017';
  end if;

  select * into v_org
  from public.organizations o
  where o.id = v_ver.organization_id
  for update;

  -- Prevent self-approval and conflict of interest.
  if private.is_org_member(v_org.id) or v_ver.submitted_by = v_admin_id then
    raise exception 'Platform administrators cannot review an organization they belong to or submitted' using errcode = 'TA016';
  end if;

  if p_decision = 'start_review' then
    if v_ver.status <> 'submitted' then
      raise exception 'Only submitted requests can be marked under review' using errcode = 'TA017';
    end if;
    v_action := 'verification_start_review';
    v_new_ver_status := 'under_review';
    v_new_org_status := 'pending';
    v_new_verified_at := null;

    update public.organization_verifications v
       set status = v_new_ver_status,
           reviewed_by = v_admin_id
     where v.id = v_ver.id;

    update public.organizations o
       set verification_status = v_new_org_status,
           verified_at = null
     where o.id = v_org.id;

  elsif p_decision = 'approve' then
    if v_ver.status not in ('submitted', 'under_review') then
      raise exception 'Only open verification requests can be approved' using errcode = 'TA017';
    end if;
    v_action := 'verification_approve';
    v_new_ver_status := 'approved';
    v_new_org_status := 'verified';
    v_new_verified_at := now();

    update public.organization_verifications v
       set status = v_new_ver_status,
           reviewed_by = v_admin_id,
           reviewed_at = v_new_verified_at,
           review_reason = v_reason
     where v.id = v_ver.id;

    update public.organizations o
       set verification_status = v_new_org_status,
           verified_at = v_new_verified_at
     where o.id = v_org.id;

  else
    if v_ver.status not in ('submitted', 'under_review') then
      raise exception 'Only open verification requests can be rejected' using errcode = 'TA017';
    end if;
    v_action := 'verification_reject';
    v_new_ver_status := 'rejected';
    v_new_org_status := 'rejected';
    v_new_verified_at := null;

    update public.organization_verifications v
       set status = v_new_ver_status,
           reviewed_by = v_admin_id,
           reviewed_at = now(),
           review_reason = v_reason
     where v.id = v_ver.id;

    update public.organizations o
       set verification_status = v_new_org_status,
           verified_at = null
     where o.id = v_org.id;
  end if;

  insert into public.admin_audit_logs (
    actor_user_id,
    action,
    target_organization_id,
    target_verification_id,
    previous_verification_status,
    new_verification_status,
    previous_lifecycle_status,
    new_lifecycle_status,
    reason
  )
  values (
    v_admin_id,
    v_action,
    v_org.id,
    v_ver.id,
    v_org.verification_status,
    v_new_org_status,
    v_org.lifecycle_status,
    v_org.lifecycle_status,
    v_reason
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: Platform admin revokes an organization's verified status (preserves history)
-- ---------------------------------------------------------------------------
create function public.admin_revoke_organization_verification(
  p_organization_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid := (select auth.uid());
  v_org public.organizations%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if v_admin_id is null or not private.is_platform_admin() then
    raise exception 'Platform administrator privileges required' using errcode = '42501';
  end if;
  if char_length(v_reason) < 5 or char_length(v_reason) > 4000 then
    raise exception 'Provide a revocation reason between 5 and 4000 characters' using errcode = '22023';
  end if;

  select * into v_org
  from public.organizations o
  where o.id = p_organization_id
  for update;

  if not found then
    raise exception 'Organization not found' using errcode = 'TA017';
  end if;
  if private.is_org_member(v_org.id) then
    raise exception 'Platform administrators cannot revoke an organization they belong to' using errcode = 'TA016';
  end if;
  if v_org.verification_status <> 'verified' then
    raise exception 'Only verified organizations can have verification revoked' using errcode = 'TA017';
  end if;

  update public.organizations o
     set verification_status = 'revoked',
         verified_at = null
   where o.id = v_org.id;

  insert into public.admin_audit_logs (
    actor_user_id,
    action,
    target_organization_id,
    previous_verification_status,
    new_verification_status,
    previous_lifecycle_status,
    new_lifecycle_status,
    reason
  )
  values (
    v_admin_id,
    'verification_revoke',
    v_org.id,
    v_org.verification_status,
    'revoked',
    v_org.lifecycle_status,
    v_org.lifecycle_status,
    v_reason
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: Platform admin suspends or reactivates an organization
-- ---------------------------------------------------------------------------
create function public.admin_set_organization_lifecycle(
  p_organization_id uuid,
  p_lifecycle_status public.organization_lifecycle_status,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin_id uuid := (select auth.uid());
  v_org public.organizations%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_action public.admin_audit_action;
begin
  if v_admin_id is null or not private.is_platform_admin() then
    raise exception 'Platform administrator privileges required' using errcode = '42501';
  end if;
  if p_lifecycle_status not in ('active', 'suspended') then
    raise exception 'Only active or suspended lifecycle transitions are supported here' using errcode = '22023';
  end if;
  if char_length(v_reason) < 5 or char_length(v_reason) > 4000 then
    raise exception 'Provide a reason between 5 and 4000 characters' using errcode = '22023';
  end if;

  select * into v_org
  from public.organizations o
  where o.id = p_organization_id
  for update;

  if not found then
    raise exception 'Organization not found' using errcode = 'TA018';
  end if;
  if private.is_org_member(v_org.id) then
    raise exception 'Platform administrators cannot change lifecycle for an organization they belong to' using errcode = 'TA016';
  end if;
  if v_org.lifecycle_status = p_lifecycle_status or v_org.lifecycle_status = 'closed' then
    raise exception 'Invalid lifecycle state transition' using errcode = 'TA018';
  end if;

  v_action := case
    when p_lifecycle_status = 'suspended' then 'organization_suspend'::public.admin_audit_action
    else 'organization_reactivate'::public.admin_audit_action
  end;

  update public.organizations o
     set lifecycle_status = p_lifecycle_status
   where o.id = v_org.id;

  insert into public.admin_audit_logs (
    actor_user_id,
    action,
    target_organization_id,
    previous_verification_status,
    new_verification_status,
    previous_lifecycle_status,
    new_lifecycle_status,
    reason
  )
  values (
    v_admin_id,
    v_action,
    v_org.id,
    v_org.verification_status,
    v_org.verification_status,
    v_org.lifecycle_status,
    p_lifecycle_status,
    v_reason
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: Verification history for org members or platform admins (no email leaks)
-- ---------------------------------------------------------------------------
create function public.list_organization_verification_history(p_organization_id uuid)
returns table (
  verification_id uuid,
  status public.verification_request_status,
  submission_notes text,
  submitted_at timestamptz,
  submitted_by_name text,
  reviewed_at timestamptz,
  reviewed_by_name text,
  review_reason text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    v.id,
    v.status,
    v.submission_notes,
    v.submitted_at,
    coalesce(sub_p.display_name, 'Organization Owner') as submitted_by_name,
    v.reviewed_at,
    case
      when v.reviewed_by is not null then coalesce(rev_p.display_name, 'TraceAfrica Platform Admin')
      else null
    end as reviewed_by_name,
    v.review_reason
  from public.organization_verifications v
  left join public.profiles sub_p on sub_p.id = v.submitted_by
  left join public.profiles rev_p on rev_p.id = v.reviewed_by
  where v.organization_id = p_organization_id
    and (private.is_org_member(p_organization_id) or private.is_platform_admin())
  order by v.submitted_at desc;
$$;

-- ---------------------------------------------------------------------------
-- RPC: Admin-only enriched audit log feed
-- ---------------------------------------------------------------------------
create function public.admin_list_audit_logs(p_limit integer default 100)
returns table (
  id uuid,
  action public.admin_audit_action,
  actor_user_id uuid,
  actor_name text,
  target_organization_id uuid,
  target_organization_name text,
  target_verification_id uuid,
  previous_verification_status public.organization_verification_status,
  new_verification_status public.organization_verification_status,
  previous_lifecycle_status public.organization_lifecycle_status,
  new_lifecycle_status public.organization_lifecycle_status,
  reason text,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_admin() then
    raise exception 'Platform administrator privileges required' using errcode = '42501';
  end if;

  return query
  select
    l.id,
    l.action,
    l.actor_user_id,
    coalesce(p.display_name, u.email::text, 'Platform Admin') as actor_name,
    l.target_organization_id,
    o.name as target_organization_name,
    l.target_verification_id,
    l.previous_verification_status,
    l.new_verification_status,
    l.previous_lifecycle_status,
    l.new_lifecycle_status,
    l.reason,
    l.created_at
  from public.admin_audit_logs l
  join public.organizations o on o.id = l.target_organization_id
  left join public.profiles p on p.id = l.actor_user_id
  left join auth.users u on u.id = l.actor_user_id
  order by l.created_at desc
  limit greatest(1, least(coalesce(p_limit, 100), 250));
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC privilege grants
-- ---------------------------------------------------------------------------
revoke all on function
  public.submit_organization_verification(uuid, text, jsonb),
  public.withdraw_organization_verification(uuid),
  public.admin_review_organization_verification(uuid, text, text),
  public.admin_revoke_organization_verification(uuid, text),
  public.admin_set_organization_lifecycle(uuid, public.organization_lifecycle_status, text),
  public.list_organization_verification_history(uuid),
  public.admin_list_audit_logs(integer)
from public, anon;

grant execute on function
  public.submit_organization_verification(uuid, text, jsonb),
  public.withdraw_organization_verification(uuid),
  public.admin_review_organization_verification(uuid, text, text),
  public.admin_revoke_organization_verification(uuid, text),
  public.admin_set_organization_lifecycle(uuid, public.organization_lifecycle_status, text),
  public.list_organization_verification_history(uuid),
  public.admin_list_audit_logs(integer)
to authenticated, service_role;
