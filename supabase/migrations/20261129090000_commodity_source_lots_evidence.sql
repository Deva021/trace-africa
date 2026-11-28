-- T2.1 — Commodity catalog, source lots, declared sources and private lot evidence
--
-- Forward-only. Depends on 20261128170000 (identity/tenancy) and 20261128180000 (T1.4).
-- Non-destructive: creates new types, tables, functions, policies and one private bucket.
--
-- Model
--   commodities                 global catalog (coffee, mineral enabled; sesame listed, not yet enabled)
--   batches                     one row per lot. T2.1 creates only batch_kind = 'source'
--                               (organization-declared source lots). T2.3 adds derived lots to the
--                               same table; T2.2 owns lifecycle transitions and chain registration.
--   batch_source_declarations   optional organization-declared sources (farm, cooperative, mine, ...)
--   evidence_documents          metadata for private files in the lot-evidence bucket
--
-- Everything here is an organization's DECLARATION. Nothing in this migration verifies origin,
-- grade, licenses or assays, and nothing marks a record as registered on-chain.
--
-- Security
--   * RLS on every table; tenant reads require active membership; writes require an active
--     Owner/Editor of an active organization and a lot still in 'draft'.
--   * Client writes go through column-scoped grants (organization_id, creator, lifecycle and
--     kind are never client-writable after insert) and through the invoker RPCs
--     create_source_lot / update_source_lot, which run under the caller's RLS.
--   * A validation trigger enforces the category-specific `details` structure on every write
--     path, so JSONB is never accepted unvalidated.
--
-- Error contract (SQLSTATE, surfaced as error.code by PostgREST):
--   42501 not permitted            22023 invalid argument          23505 duplicate reference
--   TA101 immutable field changed  TA102 commodity not enabled     TA103 unit not allowed
--   TA104 invalid date             TA105 invalid commodity details TA106 lot is not editable
--   TA107 evidence file missing    TA108 evidence file mismatch    TA109 invalid source declaration
--   TA110 lot not found / not editable                             TA111 lot changed concurrently
--   TA112 invalid quantity

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.commodity_class as enum ('agricultural', 'mineral');
-- Mass units only; codes fit the 8-byte on-chain unit field. No volume units, no
-- implicit conversion: the declared unit is stored as declared.
create type public.quantity_unit as enum ('kg', 'g', 't', 'lb', 'ct');
-- T2.3 adds 'derived'.
create type public.batch_kind as enum ('source');
-- Mirrors the frozen domain type BatchLifecycleStatus. T2.1 only ever writes 'draft';
-- transitions belong to T2.2+ (finalization/registration) and later tasks.
create type public.batch_lifecycle_status as enum ('draft', 'available', 'transfer_pending', 'consumed');
create type public.declared_source_type as enum (
  'farm', 'producer', 'cooperative', 'washing_station', 'collector', 'supplier',
  'mine', 'mining_site', 'trader', 'other'
);
create type public.evidence_document_type as enum (
  'quality_report', 'producer_document', 'assay_report', 'origin_declaration',
  'supplier_document', 'license_permit', 'certificate', 'photo', 'other'
);

-- ---------------------------------------------------------------------------
-- commodities: global catalog (read-only for clients)
-- ---------------------------------------------------------------------------
create table public.commodities (
  code text primary key check (code ~ '^[a-z][a-z0-9_]{1,31}$'),
  commodity_class public.commodity_class not null,
  label text not null check (char_length(btrim(label)) between 2 and 80),
  description text check (description is null or char_length(description) <= 500),
  allowed_units public.quantity_unit[] not null check (cardinality(allowed_units) > 0),
  details_schema_version smallint not null default 1 check (details_schema_version > 0),
  lot_creation_enabled boolean not null default false,
  sort_order smallint not null default 100,
  created_at timestamptz not null default now()
);
comment on table public.commodities is 'Commodity catalog. Changed only by migrations. lot_creation_enabled gates which categories have a validated details schema.';

insert into public.commodities (code, commodity_class, label, description, allowed_units, details_schema_version, lot_creation_enabled, sort_order)
values
  ('coffee', 'agricultural', 'Coffee', 'Coffee lots: cherry, parchment, green or roasted.', array['kg', 't', 'lb']::public.quantity_unit[], 1, true, 10),
  ('mineral', 'mineral', 'Mineral / gemstone', 'Ores, concentrates, metals and gemstones.', array['kg', 'g', 't', 'ct']::public.quantity_unit[], 1, true, 20),
  ('sesame', 'agricultural', 'Sesame', 'Sesame seed lots. The detailed record format is planned; creating sesame lots is not enabled yet.', array['kg', 't']::public.quantity_unit[], 1, false, 30)
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- Category-specific details validation (shared by trigger and documentation)
-- Returns NULL when valid, otherwise a short reason.
-- ---------------------------------------------------------------------------
create function private.json_text_ok(p_value jsonb, p_min integer, p_max integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p_value) = 'string'
    and char_length(p_value #>> '{}') between p_min and p_max
    and (p_value #>> '{}') = btrim(p_value #>> '{}');
$$;

create function private.json_int_between(p_value jsonb, p_min integer, p_max integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  -- CASE guarantees the cast only runs on JSON numbers.
  select case
    when jsonb_typeof(p_value) = 'number' then
      (p_value #>> '{}')::numeric = trunc((p_value #>> '{}')::numeric)
      and (p_value #>> '{}')::numeric between p_min and p_max
    else false
  end;
$$;

create function private.json_past_date_ok(p_value jsonb)
returns boolean
language plpgsql
stable
set search_path = ''
as $$
declare
  v_date date;
begin
  if jsonb_typeof(p_value) <> 'string' or (p_value #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then
    return false;
  end if;
  v_date := (p_value #>> '{}')::date;
  return v_date between date '1900-01-01' and current_date;
exception when others then
  return false;
end;
$$;

create function private.commodity_details_error(p_commodity_code text, p_details jsonb)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_key text;
  v_allowed text[];
  v_item jsonb;
  v_assay jsonb;
  v_year integer := extract(year from current_date)::integer;
begin
  if p_details is null or jsonb_typeof(p_details) <> 'object' then
    return 'details must be an object';
  end if;

  if p_commodity_code = 'coffee' then
    v_allowed := array['coffee_form', 'processing_method', 'harvest_year', 'species', 'variety',
                       'quality_grade', 'altitude_min_m', 'altitude_max_m', 'certifications', 'processing_notes'];
  elsif p_commodity_code = 'mineral' then
    v_allowed := array['mineral_type', 'physical_form', 'grade_or_purity', 'assay', 'license_reference', 'handling_notes'];
  else
    return 'no details schema for commodity ' || coalesce(p_commodity_code, '(null)');
  end if;

  for v_key in select jsonb_object_keys(p_details) loop
    if not (v_key = any (v_allowed)) then
      return 'unexpected field ' || v_key;
    end if;
  end loop;

  if p_commodity_code = 'coffee' then
    if not coalesce((p_details ->> 'coffee_form') in ('fresh_cherry', 'dried_cherry', 'parchment', 'green', 'roasted'), false)
       or jsonb_typeof(p_details -> 'coffee_form') <> 'string' then
      return 'coffee_form is required';
    end if;
    if not coalesce((p_details ->> 'processing_method') in ('washed', 'natural', 'honey', 'semi_washed', 'wet_hulled', 'anaerobic', 'other'), false)
       or jsonb_typeof(p_details -> 'processing_method') <> 'string' then
      return 'processing_method is required';
    end if;
    if not coalesce(private.json_int_between(p_details -> 'harvest_year', 1950, v_year + 1), false) then
      return 'harvest_year is required';
    end if;
    if p_details ? 'species'
       and (jsonb_typeof(p_details -> 'species') <> 'string'
            or (p_details ->> 'species') not in ('arabica', 'robusta', 'liberica', 'excelsa', 'other')) then
      return 'species is invalid';
    end if;
    if p_details ? 'variety' and not private.json_text_ok(p_details -> 'variety', 1, 100) then
      return 'variety is invalid';
    end if;
    if p_details ? 'quality_grade' and not private.json_text_ok(p_details -> 'quality_grade', 1, 50) then
      return 'quality_grade is invalid';
    end if;
    if p_details ? 'altitude_min_m' and not coalesce(private.json_int_between(p_details -> 'altitude_min_m', 0, 6000), false) then
      return 'altitude_min_m is invalid';
    end if;
    if p_details ? 'altitude_max_m' and not coalesce(private.json_int_between(p_details -> 'altitude_max_m', 0, 6000), false) then
      return 'altitude_max_m is invalid';
    end if;
    if p_details ? 'altitude_min_m' and p_details ? 'altitude_max_m'
       and (p_details ->> 'altitude_min_m')::numeric > (p_details ->> 'altitude_max_m')::numeric then
      return 'altitude range is reversed';
    end if;
    if p_details ? 'certifications' then
      if jsonb_typeof(p_details -> 'certifications') <> 'array'
         or jsonb_array_length(p_details -> 'certifications') not between 1 and 10 then
        return 'certifications is invalid';
      end if;
      for v_item in select jsonb_array_elements(p_details -> 'certifications') loop
        if not private.json_text_ok(v_item, 1, 100) then
          return 'certifications is invalid';
        end if;
      end loop;
    end if;
    if p_details ? 'processing_notes' and not private.json_text_ok(p_details -> 'processing_notes', 1, 1000) then
      return 'processing_notes is invalid';
    end if;
    return null;
  end if;

  -- mineral
  if not coalesce(private.json_text_ok(p_details -> 'mineral_type', 2, 100), false) then
    return 'mineral_type is required';
  end if;
  if not coalesce((p_details ->> 'physical_form') in ('ore', 'concentrate', 'alluvial', 'rough', 'cut_polished', 'dore', 'refined_metal', 'powder', 'other'), false)
     or jsonb_typeof(p_details -> 'physical_form') <> 'string' then
    return 'physical_form is required';
  end if;
  if p_details ? 'grade_or_purity' and not private.json_text_ok(p_details -> 'grade_or_purity', 1, 100) then
    return 'grade_or_purity is invalid';
  end if;
  if p_details ? 'license_reference' and not private.json_text_ok(p_details -> 'license_reference', 1, 100) then
    return 'license_reference is invalid';
  end if;
  if p_details ? 'handling_notes' and not private.json_text_ok(p_details -> 'handling_notes', 1, 2000) then
    return 'handling_notes is invalid';
  end if;
  if p_details ? 'assay' then
    v_assay := p_details -> 'assay';
    if jsonb_typeof(v_assay) <> 'object' or v_assay = '{}'::jsonb then
      return 'assay is invalid';
    end if;
    for v_key in select jsonb_object_keys(v_assay) loop
      if not (v_key = any (array['laboratory', 'report_reference', 'assay_date', 'result_summary'])) then
        return 'unexpected assay field ' || v_key;
      end if;
    end loop;
    if (v_assay ? 'laboratory' and not private.json_text_ok(v_assay -> 'laboratory', 1, 200))
       or (v_assay ? 'report_reference' and not private.json_text_ok(v_assay -> 'report_reference', 1, 100))
       or (v_assay ? 'result_summary' and not private.json_text_ok(v_assay -> 'result_summary', 1, 1000))
       or (v_assay ? 'assay_date' and not private.json_past_date_ok(v_assay -> 'assay_date')) then
      return 'assay is invalid';
    end if;
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- batches: lots (T2.1: organization-declared source lots)
-- ---------------------------------------------------------------------------
create table public.batches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete restrict,
  batch_kind public.batch_kind not null default 'source',
  commodity_code text not null references public.commodities (code) on update restrict on delete restrict,
  reference text not null check (reference ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$'),
  name text not null check (char_length(name) between 2 and 200 and name = btrim(name)),
  origin_country_code text not null check (origin_country_code ~ '^[A-Z]{2}$'),
  origin_region text check (origin_region is null or (char_length(origin_region) between 1 and 200 and origin_region = btrim(origin_region))),
  origin_locality text check (origin_locality is null or (char_length(origin_locality) between 1 and 200 and origin_locality = btrim(origin_locality))),
  quantity numeric(15, 6) not null check (quantity > 0),
  quantity_unit public.quantity_unit not null,
  production_period_start date,
  production_period_end date,
  details jsonb not null check (jsonb_typeof(details) = 'object'),
  details_schema_version smallint not null default 1,
  notes text check (notes is null or char_length(notes) <= 4000),
  lifecycle_status public.batch_lifecycle_status not null default 'draft',
  creation_request_id uuid,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint batches_id_organization_key unique (id, organization_id),
  constraint batches_reference_per_organization unique (organization_id, reference),
  constraint batches_request_per_organization unique (organization_id, creation_request_id),
  constraint batches_production_period_order
    check (production_period_start is null or production_period_end is null or production_period_end >= production_period_start)
);
comment on table public.batches is 'Lots. T2.1 writes organization-declared source lots (batch_kind = source, lifecycle_status = draft). Origin, grade and source fields are declarations, not verified facts.';
comment on column public.batches.quantity is 'Exact declared quantity in quantity_unit (max 9 integer + 6 fractional digits, so quantity * 10^6 fits an on-chain u64). Never converted between units.';

create index batches_organization_created_idx on public.batches (organization_id, created_at desc);
create index batches_organization_commodity_idx on public.batches (organization_id, commodity_code);

create trigger batches_set_updated_at
  before update on public.batches
  for each row execute function private.set_updated_at();

create function private.validate_batch()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_commodity public.commodities%rowtype;
  v_error text;
begin
  if tg_op = 'UPDATE' then
    if new.organization_id <> old.organization_id
       or new.commodity_code <> old.commodity_code
       or new.batch_kind <> old.batch_kind
       or new.creation_request_id is distinct from old.creation_request_id
       or new.created_at <> old.created_at
       or (new.created_by is not null and new.created_by is distinct from old.created_by) then
      raise exception 'Lot identity fields cannot change' using errcode = 'TA101';
    end if;
    -- Content may change only while the lot is a draft (status changes themselves are T2.2's).
    if old.lifecycle_status <> 'draft'
       and (new.reference, new.name, new.origin_country_code, new.origin_region, new.origin_locality,
            new.quantity, new.quantity_unit, new.production_period_start, new.production_period_end,
            new.details, new.notes)
           is distinct from
           (old.reference, old.name, old.origin_country_code, old.origin_region, old.origin_locality,
            old.quantity, old.quantity_unit, old.production_period_start, old.production_period_end,
            old.details, old.notes) then
      raise exception 'Only draft lots can be edited' using errcode = 'TA106';
    end if;
  end if;

  select * into v_commodity from public.commodities c where c.code = new.commodity_code;
  if not found or (tg_op = 'INSERT' and not v_commodity.lot_creation_enabled) then
    raise exception 'Lots of commodity % cannot be created yet', new.commodity_code using errcode = 'TA102';
  end if;
  if not (new.quantity_unit = any (v_commodity.allowed_units)) then
    raise exception 'Unit % is not allowed for %', new.quantity_unit, new.commodity_code using errcode = 'TA103';
  end if;
  if new.quantity >= 1000000000 then
    raise exception 'Quantity is too large' using errcode = 'TA112';
  end if;
  if (new.production_period_start is not null and new.production_period_start not between date '1900-01-01' and current_date)
     or (new.production_period_end is not null and new.production_period_end not between date '1900-01-01' and current_date) then
    raise exception 'Production dates must be between 1900-01-01 and today' using errcode = 'TA104';
  end if;

  v_error := private.commodity_details_error(new.commodity_code, new.details);
  if v_error is not null then
    raise exception 'Invalid % details: %', new.commodity_code, v_error using errcode = 'TA105';
  end if;

  if tg_op = 'INSERT' then
    if new.reference is null or btrim(new.reference) = '' then
      new.reference := 'LOT-' || upper(substr(replace(new.id::text, '-', ''), 1, 10));
    end if;
    new.details_schema_version := v_commodity.details_schema_version;
  end if;
  return new;
end;
$$;

create trigger batches_validate
  before insert or update on public.batches
  for each row execute function private.validate_batch();

-- ---------------------------------------------------------------------------
-- batch_source_declarations: optional, organization-declared sources
-- ---------------------------------------------------------------------------
create table public.batch_source_declarations (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null,
  organization_id uuid not null,
  source_type public.declared_source_type not null,
  name text not null check (char_length(name) between 1 and 200 and name = btrim(name)),
  country_code text check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  region text check (region is null or (char_length(region) between 1 and 200 and region = btrim(region))),
  locality text check (locality is null or (char_length(locality) between 1 and 200 and locality = btrim(locality))),
  external_reference text check (external_reference is null or (char_length(external_reference) between 1 and 200 and external_reference = btrim(external_reference))),
  notes text check (notes is null or char_length(notes) <= 2000),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint batch_source_declarations_batch_fkey
    foreign key (batch_id, organization_id) references public.batches (id, organization_id) on delete cascade,
  constraint batch_source_declarations_id_batch_key unique (id, batch_id)
);
comment on table public.batch_source_declarations is 'Sources declared by the lot''s organization (declaring organization = organization_id, declared at = created_at). Declarations are claims; T2.1 performs no verification.';
create index batch_source_declarations_batch_idx on public.batch_source_declarations (batch_id, created_at);

create trigger batch_source_declarations_set_updated_at
  before update on public.batch_source_declarations
  for each row execute function private.set_updated_at();

create function private.validate_source_declaration()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_commodity text;
  v_status public.batch_lifecycle_status;
  v_count integer;
begin
  if tg_op = 'UPDATE' and (new.batch_id <> old.batch_id or new.organization_id <> old.organization_id
     or (new.created_by is not null and new.created_by is distinct from old.created_by)) then
    raise exception 'Source declaration identity fields cannot change' using errcode = 'TA101';
  end if;
  select b.commodity_code, b.lifecycle_status into v_commodity, v_status
  from public.batches b where b.id = new.batch_id;
  if v_status is distinct from 'draft' then
    raise exception 'Only draft lots can be edited' using errcode = 'TA106';
  end if;
  if (v_commodity = 'coffee' and new.source_type not in ('farm', 'producer', 'cooperative', 'washing_station', 'collector', 'supplier', 'other'))
     or (v_commodity = 'mineral' and new.source_type not in ('mine', 'mining_site', 'collector', 'supplier', 'trader', 'other')) then
    raise exception 'Source type % does not apply to %', new.source_type, v_commodity using errcode = 'TA109';
  end if;
  if tg_op = 'INSERT' then
    select count(*) into v_count from public.batch_source_declarations d where d.batch_id = new.batch_id;
    if v_count >= 20 then
      raise exception 'A lot can have at most 20 declared sources' using errcode = 'TA109';
    end if;
  end if;
  return new;
end;
$$;

create trigger batch_source_declarations_validate
  before insert or update on public.batch_source_declarations
  for each row execute function private.validate_source_declaration();

create function private.forbid_change_unless_draft()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.batches b where b.id = old.batch_id and b.lifecycle_status <> 'draft') then
    raise exception 'Only draft lots can be edited' using errcode = 'TA106';
  end if;
  return old;
end;
$$;

create trigger batch_source_declarations_delete_only_draft
  before delete on public.batch_source_declarations
  for each row execute function private.forbid_change_unless_draft();

-- ---------------------------------------------------------------------------
-- evidence_documents: metadata of private files in the lot-evidence bucket
-- ---------------------------------------------------------------------------
create table public.evidence_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  batch_id uuid not null,
  source_declaration_id uuid,
  document_type public.evidence_document_type not null,
  storage_bucket text not null default 'lot-evidence' check (storage_bucket = 'lot-evidence'),
  storage_path text not null,
  original_filename text not null
    check (char_length(original_filename) between 1 and 255
           and strpos(original_filename, '/') = 0
           and strpos(original_filename, chr(92)) = 0
           and original_filename !~ '[[:cntrl:]]'),
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size_bytes bigint not null check (size_bytes between 1 and 10485760),
  content_sha256 bytea not null check (octet_length(content_sha256) = 32),
  description text check (description is null or char_length(description) <= 1000),
  uploaded_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  constraint evidence_documents_storage_path_key unique (storage_path),
  constraint evidence_documents_batch_fkey
    foreign key (batch_id, organization_id) references public.batches (id, organization_id) on delete cascade,
  constraint evidence_documents_source_fkey
    foreign key (source_declaration_id, batch_id) references public.batch_source_declarations (id, batch_id)
    on delete set null (source_declaration_id),
  -- The object name is fully determined by the row: <org>/<lot>/<evidence id>.<ext>
  constraint evidence_documents_path_matches_row check (
    storage_path = organization_id::text || '/' || batch_id::text || '/' || id::text || '.' ||
      case mime_type
        when 'application/pdf' then 'pdf'
        when 'image/jpeg' then 'jpg'
        when 'image/png' then 'png'
        else 'webp'
      end
  )
);
comment on table public.evidence_documents is 'Evidence submitted by the lot''s organization. Uploading evidence does not make a claim independently verified. Rows are immutable; removal is allowed only while the lot is a draft.';
create index evidence_documents_batch_idx on public.evidence_documents (batch_id, created_at);

-- A metadata row may only describe a file that really exists in the bucket at its path,
-- and (when Storage recorded them) with the same size and content type.
create function private.verify_evidence_object()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_metadata jsonb;
begin
  -- Authorize first, so this elevated trigger never reveals anything about lots the
  -- caller cannot edit (same error as the RLS check that follows).
  if not private.can_edit_batch(new.batch_id, new.organization_id) then
    raise exception 'Lot not found or not editable' using errcode = '42501';
  end if;
  select o.metadata into v_metadata
  from storage.objects o
  where o.bucket_id = 'lot-evidence' and o.name = new.storage_path;
  if not found then
    raise exception 'The evidence file was not uploaded' using errcode = 'TA107';
  end if;
  if (v_metadata ? 'size' and (v_metadata ->> 'size')::bigint <> new.size_bytes)
     or (v_metadata ? 'mimetype' and (v_metadata ->> 'mimetype') <> new.mime_type) then
    raise exception 'The evidence file does not match its metadata' using errcode = 'TA108';
  end if;
  return new;
end;
$$;

create trigger evidence_documents_verify_object
  before insert on public.evidence_documents
  for each row execute function private.verify_evidence_object();

create trigger evidence_documents_delete_only_draft
  before delete on public.evidence_documents
  for each row execute function private.forbid_change_unless_draft();

-- ---------------------------------------------------------------------------
-- Authorization helpers (caller-scoped)
-- ---------------------------------------------------------------------------
-- Owner/Editor of an ACTIVE organization (platform suspension blocks writes).
create function private.can_write_org_records(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_organization_id is not null
    and private.has_org_role(p_organization_id, array['owner', 'editor']::public.organization_role[])
    and exists (
      select 1 from public.organizations o
      where o.id = p_organization_id and o.lifecycle_status = 'active'
    );
$$;

-- The lot exists in that organization, is a draft source lot, and the caller may write it.
create function private.can_edit_batch(p_batch_id uuid, p_organization_id uuid)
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
    and private.can_write_org_records(p_organization_id);
$$;

-- Storage object name: <organization uuid>/<batch uuid>/<file uuid>.<pdf|jpg|png|webp>
create function private.lot_evidence_path_part(p_object_name text, p_part integer)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p_object_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png|webp)$'
      and p_part in (1, 2)
    then split_part(p_object_name, '/', p_part)::uuid
    else null
  end;
$$;

revoke all on function
  private.json_text_ok(jsonb, integer, integer),
  private.json_int_between(jsonb, integer, integer),
  private.json_past_date_ok(jsonb),
  private.commodity_details_error(text, jsonb),
  private.validate_batch(),
  private.validate_source_declaration(),
  private.forbid_change_unless_draft(),
  private.verify_evidence_object(),
  private.can_write_org_records(uuid),
  private.can_edit_batch(uuid, uuid),
  private.lot_evidence_path_part(text, integer)
from public, anon, authenticated;

grant execute on function
  private.json_text_ok(jsonb, integer, integer),
  private.json_int_between(jsonb, integer, integer),
  private.json_past_date_ok(jsonb),
  private.commodity_details_error(text, jsonb),
  private.can_write_org_records(uuid),
  private.can_edit_batch(uuid, uuid),
  private.lot_evidence_path_part(text, integer)
to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Write RPCs (SECURITY INVOKER: they run under the caller's grants and RLS; they
-- exist to make lot + sources writes atomic and creation idempotent)
-- ---------------------------------------------------------------------------

-- Upserts declared sources from p_sources (a JSON array of objects): items with the
-- "id" of an existing declaration on this lot update it; items without an id are
-- inserted. Removing a declaration is a separate, RLS-checked delete by the caller
-- (migrations here contain no DELETE statements).
create function private.upsert_source_declarations(p_batch_id uuid, p_organization_id uuid, p_sources jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_item jsonb;
  v_key text;
  v_id uuid;
begin
  if p_sources is null then
    return;
  end if;
  if jsonb_typeof(p_sources) <> 'array' or jsonb_array_length(p_sources) > 20 then
    raise exception 'Declared sources must be an array of at most 20 items' using errcode = 'TA109';
  end if;
  for v_item in select jsonb_array_elements(p_sources) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Each declared source must be an object' using errcode = 'TA109';
    end if;
    for v_key in select jsonb_object_keys(v_item) loop
      if not (v_key = any (array['id', 'source_type', 'name', 'country_code', 'region', 'locality', 'external_reference', 'notes'])) then
        raise exception 'Unexpected declared source field %', v_key using errcode = 'TA109';
      end if;
    end loop;
  end loop;

  for v_item in select jsonb_array_elements(p_sources) loop
    if v_item ? 'id' and (v_item ->> 'id') is not null then
      update public.batch_source_declarations d
         set source_type = (v_item ->> 'source_type')::public.declared_source_type,
             name = v_item ->> 'name',
             country_code = v_item ->> 'country_code',
             region = v_item ->> 'region',
             locality = v_item ->> 'locality',
             external_reference = v_item ->> 'external_reference',
             notes = v_item ->> 'notes'
       where d.id = (v_item ->> 'id')::uuid and d.batch_id = p_batch_id
      returning d.id into v_id;
      if v_id is null then
        raise exception 'Declared source not found on this lot' using errcode = 'TA109';
      end if;
      v_id := null;
    else
      insert into public.batch_source_declarations
        (batch_id, organization_id, source_type, name, country_code, region, locality, external_reference, notes)
      values (
        p_batch_id, p_organization_id,
        (v_item ->> 'source_type')::public.declared_source_type,
        v_item ->> 'name', v_item ->> 'country_code', v_item ->> 'region', v_item ->> 'locality',
        v_item ->> 'external_reference', v_item ->> 'notes'
      );
    end if;
  end loop;
end;
$$;

create function public.create_source_lot(
  p_organization_id uuid,
  p_request_id uuid,
  p_commodity_code text,
  p_name text,
  p_origin_country_code text,
  p_quantity text,
  p_quantity_unit public.quantity_unit,
  p_details jsonb,
  p_reference text default null,
  p_origin_region text default null,
  p_origin_locality text default null,
  p_production_period_start date default null,
  p_production_period_end date default null,
  p_notes text default null,
  p_sources jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid;
  v_constraint text;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_request_id is null or p_organization_id is null then
    raise exception 'Organization and request id are required' using errcode = '22023';
  end if;
  -- Quantities arrive as decimal strings so no binary floating point is involved.
  if p_quantity is null or p_quantity !~ '^[0-9]{1,9}(\.[0-9]{1,6})?$' or p_quantity::numeric <= 0 then
    raise exception 'Quantity must be a positive decimal with at most 9 integer and 6 fractional digits' using errcode = 'TA112';
  end if;

  -- Idempotency: the same request returns the lot it already created.
  select b.id into v_id from public.batches b
  where b.organization_id = p_organization_id and b.creation_request_id = p_request_id;
  if v_id is not null then
    return v_id;
  end if;

  begin
    insert into public.batches (
      organization_id, commodity_code, reference, name, origin_country_code, origin_region, origin_locality,
      quantity, quantity_unit, production_period_start, production_period_end, details, notes, creation_request_id
    ) values (
      p_organization_id, p_commodity_code, nullif(btrim(p_reference), ''), p_name, p_origin_country_code,
      p_origin_region, p_origin_locality, p_quantity::numeric, p_quantity_unit, p_production_period_start,
      p_production_period_end, p_details, p_notes, p_request_id
    )
    returning id into v_id;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'batches_request_per_organization' then
      select b.id into v_id from public.batches b
      where b.organization_id = p_organization_id and b.creation_request_id = p_request_id;
      return v_id;
    end if;
    raise;
  end;

  perform private.upsert_source_declarations(v_id, p_organization_id, p_sources);
  return v_id;
end;
$$;

create function public.update_source_lot(
  p_batch_id uuid,
  p_expected_updated_at timestamptz,
  p_name text,
  p_reference text,
  p_origin_country_code text,
  p_quantity text,
  p_quantity_unit public.quantity_unit,
  p_details jsonb,
  p_origin_region text default null,
  p_origin_locality text default null,
  p_production_period_start date default null,
  p_production_period_end date default null,
  p_notes text default null,
  p_sources jsonb default null
)
returns timestamptz
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_organization_id uuid;
  v_updated_at timestamptz;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity !~ '^[0-9]{1,9}(\.[0-9]{1,6})?$' or p_quantity::numeric <= 0 then
    raise exception 'Quantity must be a positive decimal with at most 9 integer and 6 fractional digits' using errcode = 'TA112';
  end if;

  -- RLS hides lots the caller cannot edit, so "missing" and "forbidden" look the same.
  select b.organization_id, b.updated_at into v_organization_id, v_updated_at
  from public.batches b
  where b.id = p_batch_id
  for update;
  if v_organization_id is null or not private.can_edit_batch(p_batch_id, v_organization_id) then
    raise exception 'Lot not found or not editable' using errcode = 'TA110';
  end if;
  if p_expected_updated_at is not null and v_updated_at <> p_expected_updated_at then
    raise exception 'The lot was changed by someone else' using errcode = 'TA111';
  end if;

  update public.batches b
     set name = p_name,
         reference = coalesce(nullif(btrim(p_reference), ''), b.reference),
         origin_country_code = p_origin_country_code,
         origin_region = p_origin_region,
         origin_locality = p_origin_locality,
         quantity = p_quantity::numeric,
         quantity_unit = p_quantity_unit,
         production_period_start = p_production_period_start,
         production_period_end = p_production_period_end,
         details = p_details,
         notes = p_notes
   where b.id = p_batch_id
  returning b.updated_at into v_updated_at;

  perform private.upsert_source_declarations(p_batch_id, v_organization_id, p_sources);
  return v_updated_at;
end;
$$;

revoke all on function
  private.upsert_source_declarations(uuid, uuid, jsonb),
  public.create_source_lot(uuid, uuid, text, text, text, text, public.quantity_unit, jsonb, text, text, text, date, date, text, jsonb),
  public.update_source_lot(uuid, timestamptz, text, text, text, text, public.quantity_unit, jsonb, text, text, date, date, text, jsonb)
from public, anon;

grant execute on function
  private.upsert_source_declarations(uuid, uuid, jsonb),
  public.create_source_lot(uuid, uuid, text, text, text, text, public.quantity_unit, jsonb, text, text, text, date, date, text, jsonb),
  public.update_source_lot(uuid, timestamptz, text, text, text, text, public.quantity_unit, jsonb, text, text, date, date, text, jsonb)
to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Table privileges (least privilege, column-scoped writes)
-- ---------------------------------------------------------------------------
revoke all on table public.commodities, public.batches, public.batch_source_declarations, public.evidence_documents
from anon, authenticated;
grant all on table public.commodities, public.batches, public.batch_source_declarations, public.evidence_documents
to service_role;

grant select on table public.commodities, public.batches, public.batch_source_declarations, public.evidence_documents
to authenticated;

grant insert (
  organization_id, commodity_code, reference, name, origin_country_code, origin_region, origin_locality,
  quantity, quantity_unit, production_period_start, production_period_end, details, notes, creation_request_id
) on public.batches to authenticated;
grant update (
  reference, name, origin_country_code, origin_region, origin_locality, quantity, quantity_unit,
  production_period_start, production_period_end, details, notes
) on public.batches to authenticated;

grant insert (batch_id, organization_id, source_type, name, country_code, region, locality, external_reference, notes)
  on public.batch_source_declarations to authenticated;
grant update (source_type, name, country_code, region, locality, external_reference, notes)
  on public.batch_source_declarations to authenticated;
grant delete on public.batch_source_declarations to authenticated;

grant insert (
  id, organization_id, batch_id, source_declaration_id, document_type, storage_path, original_filename,
  mime_type, size_bytes, content_sha256, description
) on public.evidence_documents to authenticated;
grant delete on public.evidence_documents to authenticated;
-- No UPDATE on evidence_documents: evidence rows are immutable.

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.commodities enable row level security;
alter table public.batches enable row level security;
alter table public.batch_source_declarations enable row level security;
alter table public.evidence_documents enable row level security;

create policy "commodities: signed-in users read"
  on public.commodities for select to authenticated
  using (true);

create policy "batches: members read"
  on public.batches for select to authenticated
  using (private.is_org_member(organization_id));

create policy "batches: owners and editors create draft source lots"
  on public.batches for insert to authenticated
  with check (
    private.can_write_org_records(organization_id)
    and batch_kind = 'source'
    and lifecycle_status = 'draft'
    and created_by = (select auth.uid())
  );

create policy "batches: owners and editors edit drafts"
  on public.batches for update to authenticated
  using (private.can_write_org_records(organization_id) and lifecycle_status = 'draft')
  with check (private.can_write_org_records(organization_id) and lifecycle_status = 'draft');

create policy "batch_source_declarations: members read"
  on public.batch_source_declarations for select to authenticated
  using (private.is_org_member(organization_id));

create policy "batch_source_declarations: owners and editors add to drafts"
  on public.batch_source_declarations for insert to authenticated
  with check (private.can_edit_batch(batch_id, organization_id) and created_by = (select auth.uid()));

create policy "batch_source_declarations: owners and editors edit drafts"
  on public.batch_source_declarations for update to authenticated
  using (private.can_edit_batch(batch_id, organization_id))
  with check (private.can_edit_batch(batch_id, organization_id));

create policy "batch_source_declarations: owners and editors remove on drafts"
  on public.batch_source_declarations for delete to authenticated
  using (private.can_edit_batch(batch_id, organization_id));

create policy "evidence_documents: members read"
  on public.evidence_documents for select to authenticated
  using (private.is_org_member(organization_id));

create policy "evidence_documents: owners and editors attach to drafts"
  on public.evidence_documents for insert to authenticated
  with check (private.can_edit_batch(batch_id, organization_id) and uploaded_by = (select auth.uid()));

create policy "evidence_documents: owners and editors remove from drafts"
  on public.evidence_documents for delete to authenticated
  using (private.can_edit_batch(batch_id, organization_id));

-- ---------------------------------------------------------------------------
-- Private lot-evidence bucket
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'lot-evidence',
  'lot-evidence',
  false,
  10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- read: any active member of the lot's organization (Viewers included)
create policy "traceafrica lot evidence: members read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'lot-evidence'
    and private.is_org_member(private.lot_evidence_path_part(name, 1))
  );

-- upload: Owner/Editor, only into <their org>/<their draft lot>/<uuid>.<ext>
create policy "traceafrica lot evidence: owners and editors upload to drafts"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'lot-evidence'
    and private.can_edit_batch(private.lot_evidence_path_part(name, 2), private.lot_evidence_path_part(name, 1))
  );

-- delete: Owner/Editor while the lot is a draft. No UPDATE policy: files are never overwritten.
create policy "traceafrica lot evidence: owners and editors remove files"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'lot-evidence'
    and private.can_edit_batch(private.lot_evidence_path_part(name, 2), private.lot_evidence_path_part(name, 1))
  );
