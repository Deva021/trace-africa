-- T1.3 — Private organization evidence storage
--
-- Bucket: organization-evidence (private, 10 MiB, PDF/JPEG/PNG/WebP only)
-- Object path convention: <organization_id>/verification/<file name>
--
-- Access is decided by RLS on storage.objects using the caller's real membership,
-- not by the path alone:
--   read    : active Owner/Editor of that organization, or an active platform admin
--   upload  : active Owner/Editor of that organization, only under verification/
--   update  : nobody (evidence is immutable; upload a new file instead)
--   delete  : active Owner of that organization
-- No public URLs: the bucket is private, so files are reachable only through
-- authenticated downloads or short-lived signed URLs created by an authorized user.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'organization-evidence',
  'organization-evidence',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Parse the organization id from the first path segment; null if it is not a UUID.
create function private.evidence_organization_id(p_object_name text)
returns uuid
language sql
stable
set search_path = ''
as $$
  select case
    when (storage.foldername(p_object_name))[1]
         ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    then ((storage.foldername(p_object_name))[1])::uuid
    else null
  end;
$$;

-- Accept only <organization_id>/verification/<file name>.
create function private.is_valid_evidence_path(p_object_name text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select private.evidence_organization_id(p_object_name) is not null
    and array_length(storage.foldername(p_object_name), 1) = 2
    and (storage.foldername(p_object_name))[2] = 'verification';
$$;

revoke all on function
  private.evidence_organization_id(text),
  private.is_valid_evidence_path(text)
from public, anon, authenticated;

grant execute on function
  private.evidence_organization_id(text),
  private.is_valid_evidence_path(text)
to authenticated, service_role;

create policy "traceafrica evidence: owners, editors and platform admins read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'organization-evidence'
    and (
      private.has_org_role(
        private.evidence_organization_id(name),
        array['owner', 'editor']::public.organization_role[]
      )
      or private.is_platform_admin()
    )
  );

create policy "traceafrica evidence: owners and editors upload"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'organization-evidence'
    and private.is_valid_evidence_path(name)
    and private.has_org_role(
      private.evidence_organization_id(name),
      array['owner', 'editor']::public.organization_role[]
    )
  );

create policy "traceafrica evidence: owners delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'organization-evidence'
    and private.has_org_role(
      private.evidence_organization_id(name),
      array['owner']::public.organization_role[]
    )
  );
