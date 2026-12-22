-- Run after business_settings_postgres_fixture.sql.
-- All data and users are synthetic and confined to disposable PostgreSQL.

insert into auth.users(id) values
 ('70000000-0000-4000-8000-000000000001'),
 ('70000000-0000-4000-8000-000000000002'),
 ('70000000-0000-4000-8000-000000000003');

insert into public.businesses(id,name) values
 ('71000000-0000-4000-8000-000000000001','Settings Test Shop A'),
 ('71000000-0000-4000-8000-000000000002','Settings Test Shop B');

insert into public.business_members(business_id,user_id,role) values
 ('71000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001','admin'),
 ('71000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000002','staff'),
 ('71000000-0000-4000-8000-000000000002','70000000-0000-4000-8000-000000000003','admin');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',true);

do $admin_upsert$
declare
  v_name text;
begin
  insert into public.business_settings(
    business_id,business_name,phone,address,currency,date_format,invoice_footer,receipt_message
  ) values (
    '71000000-0000-4000-8000-000000000001',
    'Shop A Updated','03000000001','Main Street','PKR','DD/MM/YYYY','Thank you','Visit again'
  )
  on conflict (business_id) do update
    set business_name=excluded.business_name,
        phone=excluded.phone,
        address=excluded.address,
        currency=excluded.currency,
        date_format=excluded.date_format,
        invoice_footer=excluded.invoice_footer,
        receipt_message=excluded.receipt_message,
        updated_at=now()
  returning business_name into v_name;

  if v_name <> 'Shop A Updated' then
    raise exception 'Business admin upsert did not return the saved profile';
  end if;
end;
$admin_upsert$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000002',true);

do $staff_access$
declare
  v_count integer;
  v_changed integer;
begin
  select count(*) into v_count from public.business_settings
  where business_id='71000000-0000-4000-8000-000000000001';
  if v_count <> 1 then
    raise exception 'Business staff should be able to read their own business settings';
  end if;

  update public.business_settings
  set business_name='Staff Must Not Change This'
  where business_id='71000000-0000-4000-8000-000000000001';
  get diagnostics v_changed = row_count;
  if v_changed <> 0 then
    raise exception 'Business staff unexpectedly updated settings';
  end if;

  begin
    insert into public.business_settings(business_id,business_name)
    values ('71000000-0000-4000-8000-000000000001','Staff Insert Attempt');
    raise exception 'Business staff unexpectedly inserted settings';
  exception when insufficient_privilege then
    null;
  end;
end;
$staff_access$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000003',true);

do $cross_business$
declare
  v_count integer;
begin
  select count(*) into v_count from public.business_settings
  where business_id='71000000-0000-4000-8000-000000000001';
  if v_count <> 0 then
    raise exception 'A user from another business read the settings row';
  end if;
end;
$cross_business$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',true);

do $cross_business_write$
begin
  begin
    insert into public.business_settings(business_id,business_name)
    values ('71000000-0000-4000-8000-000000000002','Cross-business attempt');
    raise exception 'Admin wrote settings for a different business';
  exception when insufficient_privilege then
    null;
  end;
end;
$cross_business_write$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000003',true);

do $second_admin$
declare
  v_count integer;
begin
  insert into public.business_settings(business_id,business_name,currency)
  values ('71000000-0000-4000-8000-000000000002','Shop B','PKR');
  select count(*) into v_count from public.business_settings
  where business_id='71000000-0000-4000-8000-000000000002';
  if v_count <> 1 then
    raise exception 'Second business admin could not create their own settings';
  end if;
end;
$second_admin$;
commit;

select 'Business settings RLS and upsert PostgreSQL checks passed' as result;
