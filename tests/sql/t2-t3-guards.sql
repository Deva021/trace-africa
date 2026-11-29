-- Scenario checks for 20261129150000 (run against a disposable Postgres with Supabase
-- auth/storage stubs; NEVER against the shared project). Each block raises on failure.
\set ON_ERROR_STOP 1
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'a@example.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'b@example.test');
insert into public.profiles (id) values ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000b2') on conflict do nothing;
insert into public.organizations (id, name) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Org A'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Org B');
alter table public.organization_members disable trigger user;
insert into public.organization_members (organization_id, user_id, role, status) values
  ('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner', 'active'),
  ('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b2', 'owner', 'active');
alter table public.organization_members enable trigger user;

insert into public.batches (id, organization_id, commodity_code, reference, name, origin_country_code, quantity, quantity_unit, details, created_by)
select id::uuid, 'aaaaaaaa-0000-0000-0000-000000000001', 'coffee', ref, ref, 'ET', 100, 'kg',
       '{"coffee_form":"green","processing_method":"washed","harvest_year":2025}', '00000000-0000-0000-0000-0000000000a1'
from (values ('11111111-0000-0000-0000-000000000001', 'P1'), ('11111111-0000-0000-0000-000000000002', 'P2'),
             ('11111111-0000-0000-0000-000000000003', 'DRAFT3')) v(id, ref);
update public.batches set lifecycle_status = 'available', record_hash = repeat('a', 64)
 where reference in ('P1', 'P2');

-- T2.3: guards of create_transformation_draft
do $$
declare v_child uuid; v_n int; v_kind text;
begin
  begin
    perform public.create_transformation_draft('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1',
      '11111111-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'Dup', null, 10, 'kg', null);
    raise exception 'FAIL duplicate parents accepted';
  exception when sqlstate '22023' then null; end;
  begin
    perform public.create_transformation_draft('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1',
      '11111111-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000003', 'Draft input', null, 10, 'kg', null);
    raise exception 'FAIL draft parent accepted';
  exception when sqlstate 'TA106' then null; end;
  begin
    perform public.create_transformation_draft('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000b2',
      '11111111-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', 'Foreign', null, 10, 'kg', null);
    raise exception 'FAIL non-member accepted';
  exception when sqlstate '42501' then null; end;
  begin
    perform public.create_transformation_draft('bbbbbbbb-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b2',
      '11111111-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', 'Not held', null, 10, 'kg', null);
    raise exception 'FAIL lots held by another org accepted';
  exception when sqlstate '42501' then null; end;

  v_child := public.create_transformation_draft('aaaaaaaa-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1',
    '11111111-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000002', 'Blend', 'BLEND-1', 190.5, 'kg', 'blended');
  select count(*) into v_n from public.batch_lineage where child_batch_id = v_child;
  select batch_kind::text into v_kind from public.batches where id = v_child;
  if v_n <> 2 or v_kind <> 'transformed' then raise exception 'FAIL lineage % kind %', v_n, v_kind; end if;
  -- publish the child so lineage becomes immutable
  update public.batches set lifecycle_status = 'available', record_hash = repeat('c', 64) where id = v_child;
  begin
    delete from public.batch_lineage where child_batch_id = v_child;
    raise exception 'FAIL lineage of published lot deleted';
  exception when sqlstate 'TA120' then null; end;
  raise notice 'PASS T2.3 transformation draft guards + immutable lineage';
end $$;

-- T2.4: published history cannot be rewritten or deleted
do $$ begin
  begin update public.batches set name = 'Rewritten' where reference = 'P1'; raise exception 'FAIL published rewrite';
  exception when sqlstate 'TA106' then null; end;
  begin update public.batches set quantity = 1 where reference = 'P1'; raise exception 'FAIL quantity rewrite';
  exception when sqlstate 'TA106' then null; end;
  begin delete from public.batches where reference = 'P1'; raise exception 'FAIL published delete';
  exception when sqlstate 'TA120' then null; end;
  raise notice 'PASS T2.4 published lots immutable and undeletable';
end $$;

-- T2.4: corrections as an authenticated owner; descendants flagged; append-only
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000a1';
set role authenticated;
select public.append_batch_correction('11111111-0000-0000-0000-000000000001', '{"origin_region":"Sidama"}', 'Region was omitted') as correction_v1;
do $$ begin
  begin perform public.append_batch_correction('11111111-0000-0000-0000-000000000001', '{"quantity":"1"}', 'Change qty');
    raise exception 'FAIL quantity correction accepted';
  exception when sqlstate '22023' then null; end;
end $$;
reset role;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
set role authenticated;
do $$ begin
  begin perform public.append_batch_correction('11111111-0000-0000-0000-000000000001', '{"name":"Hijack"}', 'Cross tenant');
    raise exception 'FAIL cross-tenant correction accepted';
  exception when sqlstate '42501' then null; end;
  -- RLS: org B sees none of org A lots, lineage, or corrections
  if (select count(*) from public.batches) <> 0 then raise exception 'FAIL org B can read org A lots'; end if;
  if (select count(*) from public.batch_corrections) <> 0 then raise exception 'FAIL org B can read corrections'; end if;
  if (select count(*) from public.batch_lineage) <> 0 then raise exception 'FAIL org B can read lineage'; end if;
end $$;
reset role;
do $$ declare v_name text; v_flags int; v_orig text; begin
  select name, origin_region into v_name, v_orig from public.batches where reference = 'P1';
  select count(*) into v_flags from public.batch_review_flags f join public.batches b on b.id = f.batch_id where b.reference = 'BLEND-1';
  if v_orig is not null or v_name <> 'P1' then raise exception 'FAIL original row changed'; end if;
  if v_flags <> 1 then raise exception 'FAIL descendant not flagged (%)', v_flags; end if;
  begin update public.batch_corrections set reason = 'edited'; raise exception 'FAIL correction edited';
  exception when others then if sqlerrm like 'FAIL%' then raise; end if; end;
  raise notice 'PASS T2.4 versioned correction, original preserved, descendant flagged, cross-tenant blocked';
end $$;

-- Custody RLS: once org B is custodian it can read the lot (and only then)
update public.batches set custodian_organization_id = 'bbbbbbbb-0000-0000-0000-000000000002' where reference = 'P2';
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
set role authenticated;
do $$ begin
  if (select count(*) from public.batches) <> 1 then raise exception 'FAIL custodian read'; end if;
  if (select count(*) from public.batch_source_declarations) <> 0 then raise exception 'FAIL custodian reads private sources'; end if;
  raise notice 'PASS custodian org reads held lot but not private declarations';
end $$;
reset role;

-- T2.6 / T3.2: immutable terms; bank review blocked until the fee is confirmed
insert into public.sales (id, batch_id, seller_organization_id, buyer_organization_id, price_lamports, payment_method, terms, terms_hash, status)
values ('55555555-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001',
        'bbbbbbbb-0000-0000-0000-000000000002', 250000000, 'bank', '{}', repeat('d', 64), 'accepted');
do $$ begin
  begin update public.sales set price_lamports = 1 where id = '55555555-0000-0000-0000-000000000001'; raise exception 'FAIL terms changed';
  exception when sqlstate 'TA121' then null; end;
  insert into public.bank_payment_submissions (id, sale_id, seller_beneficiary, seller_payment_reference, receipt_storage_path, receipt_sha256,
    fee_beneficiary, fee_reference, fee_amount_minor, fee_currency)
  values ('66666666-0000-0000-0000-000000000001', '55555555-0000-0000-0000-000000000001', 'Seller Ltd', 'BANKREF1', 'x/receipt.pdf', repeat('e', 64),
    'Platform', 'TA-FEE-1', 500, 'USD');
  begin update public.bank_payment_submissions set review_status = 'approved' where id = '66666666-0000-0000-0000-000000000001';
    raise exception 'FAIL review before fee';
  exception when sqlstate 'TA122' then null; end;
  if (select status from public.sales where id = '55555555-0000-0000-0000-000000000001') <> 'accepted' then raise exception 'FAIL receipt marked paid'; end if;
  update public.bank_payment_submissions set fee_status = 'confirmed_simulated', review_status = 'ready_for_review' where id = '66666666-0000-0000-0000-000000000001';
  update public.bank_payment_submissions set review_status = 'approved', decision_hash = repeat('f', 64) where id = '66666666-0000-0000-0000-000000000001';
  begin update public.bank_payment_submissions set review_status = 'rejected' where id = '66666666-0000-0000-0000-000000000001';
    raise exception 'FAIL decision changed';
  exception when sqlstate 'TA120' then null; end;
  raise notice 'PASS T2.6/T3.2 immutable terms, receipt alone not paid, review gated on fee, decision final';
end $$;
-- Buyer sees the sale; an unrelated org would not (org B is the buyer here)
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000b2';
set role authenticated;
do $$ begin
  if (select count(*) from public.sales) <> 1 then raise exception 'FAIL buyer cannot read sale'; end if;
  if (select count(*) from public.bank_payment_submissions) <> 1 then raise exception 'FAIL buyer cannot read submission'; end if;
  raise notice 'PASS sale parties read sale and bank submission';
end $$;
reset role;
