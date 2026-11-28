-- Fixes for T1.3/T1.5 — organization verification requests and their evidence.
--
-- approved-destructive: only re-creates two foreign-key constraints on admin_audit_logs
-- with ON DELETE RESTRICT (no rows or columns are removed).
--
-- Problems fixed:
--   1. Owners could INSERT verification requests directly (T1.3 column grant), skipping
--      submit_organization_verification's checks (active org, not verified, status pending).
--   2. Owners could delete evidence files already attached to a verification request.
--   3. Withdrawing a request reset 'revoked'/'rejected' organizations to 'unverified'.
--   4. Evidence size/type were trusted from the client; now checked against storage metadata.
--   5. Audit-log foreign keys said CASCADE/SET NULL although audit rows are immutable; they
--      now say RESTRICT, which is what actually happens.
--   6. Viewers could list verification evidence file names; now Owners/Editors/admins only.
--   7. The admin page filtered the newest 100 platform-wide audit rows; add a per-org RPC.
--
-- Depends on 20261128190000_platform_admin_verification.sql.

-- ---------------------------------------------------------------------------
-- 1. Verification requests are created only through submit_organization_verification()
-- ---------------------------------------------------------------------------
revoke insert (organization_id, submission_notes) on public.organization_verifications from authenticated;
revoke insert on table public.organization_verifications from authenticated;
alter policy "organization_verifications: owners submit"
  on public.organization_verifications
  with check (false);

-- ---------------------------------------------------------------------------
-- 2. Attached evidence cannot be deleted
-- ---------------------------------------------------------------------------
create function private.is_attached_verification_evidence(p_object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_verification_evidence e
    where e.storage_path = p_object_name
  );
$$;

revoke all on function private.is_attached_verification_evidence(text) from public, anon, authenticated;
grant execute on function private.is_attached_verification_evidence(text) to authenticated, service_role;

alter policy "traceafrica evidence: owners delete"
  on storage.objects
  using (
    bucket_id = 'organization-evidence'
    and private.has_org_role(
      private.evidence_organization_id(name),
      array['owner']::public.organization_role[]
    )
    and not private.is_attached_verification_evidence(name)
  );

-- ---------------------------------------------------------------------------
-- 3 + 4. Remember the status before submission; verify evidence against storage
-- ---------------------------------------------------------------------------
alter table public.organization_verifications
  add column organization_status_before_submit public.organization_verification_status;

comment on column public.organization_verifications.organization_status_before_submit is
  'Organization verification_status when this request was submitted; restored if the request is withdrawn.';

create or replace function public.submit_organization_verification(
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
  v_metadata jsonb;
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
    organization_id, status, submission_notes, submitted_by, organization_status_before_submit
  )
  values (p_organization_id, 'submitted', v_notes, v_user_id, v_org.verification_status)
  returning id into v_verification_id;

  for v_item in select value from jsonb_array_elements(p_evidence) loop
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

    select obj.metadata into v_metadata
    from storage.objects obj
    where obj.bucket_id = 'organization-evidence' and obj.name = v_path;
    if not found then
      raise exception 'Evidence file was not found in private storage' using errcode = 'TA015';
    end if;
    -- The stored object, not the browser, is the source of truth for size and type.
    if (v_metadata ? 'size' and (v_metadata ->> 'size')::bigint <> v_byte_size)
       or (v_metadata ? 'mimetype' and lower(v_metadata ->> 'mimetype') <> v_mime_type) then
      raise exception 'Evidence file does not match its stored size or type' using errcode = 'TA015';
    end if;

    insert into public.organization_verification_evidence (
      organization_id, verification_id, storage_path, file_name, mime_type, byte_size, uploaded_by
    )
    values (p_organization_id, v_verification_id, v_path, v_file_name, v_mime_type, v_byte_size, v_user_id);
  end loop;

  update public.organizations o
     set verification_status = 'pending',
         verified_at = null
   where o.id = p_organization_id;

  return v_verification_id;
end;
$$;

create or replace function public.withdraw_organization_verification(p_verification_id uuid)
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

  -- Restore what the organization was before this request (e.g. keep 'revoked').
  -- 'verified' cannot occur here (verified organizations cannot submit).
  update public.organizations o
     set verification_status = coalesce(v_ver.organization_status_before_submit, 'unverified'),
         verified_at = null
   where o.id = v_ver.organization_id
     and o.verification_status = 'pending';
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Audit-log foreign keys state the real behaviour (audit rows are immutable)
-- ---------------------------------------------------------------------------
alter table public.admin_audit_logs
  drop constraint admin_audit_logs_target_organization_id_fkey,
  add constraint admin_audit_logs_target_organization_id_fkey
    foreign key (target_organization_id) references public.organizations (id) on delete restrict;

alter table public.admin_audit_logs
  drop constraint admin_audit_logs_target_verification_id_fkey,
  add constraint admin_audit_logs_target_verification_id_fkey
    foreign key (target_verification_id) references public.organization_verifications (id) on delete restrict;

-- ---------------------------------------------------------------------------
-- 6. Evidence metadata is readable by those who can read the files
-- ---------------------------------------------------------------------------
-- (Postgres stores this policy name truncated to 63 characters.)
alter policy "organization_verification_evidence: members and platform admins"
  on public.organization_verification_evidence
  using (
    private.has_org_role(organization_id, array['owner', 'editor']::public.organization_role[])
    or private.is_platform_admin()
  );

-- ---------------------------------------------------------------------------
-- 7. Per-organization audit log for the admin review page
-- ---------------------------------------------------------------------------
create function public.admin_list_organization_audit_logs(p_organization_id uuid, p_limit integer default 200)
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
    l.id, l.action, l.actor_user_id,
    coalesce(p.display_name, u.email::text, 'Platform Admin') as actor_name,
    l.target_organization_id, o.name as target_organization_name, l.target_verification_id,
    l.previous_verification_status, l.new_verification_status,
    l.previous_lifecycle_status, l.new_lifecycle_status,
    l.reason, l.created_at
  from public.admin_audit_logs l
  join public.organizations o on o.id = l.target_organization_id
  left join public.profiles p on p.id = l.actor_user_id
  left join auth.users u on u.id = l.actor_user_id
  where l.target_organization_id = p_organization_id
  order by l.created_at desc
  limit greatest(1, least(coalesce(p_limit, 200), 500));
end;
$$;

revoke all on function public.admin_list_organization_audit_logs(uuid, integer) from public, anon;
grant execute on function public.admin_list_organization_audit_logs(uuid, integer) to authenticated, service_role;
