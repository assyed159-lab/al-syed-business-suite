-- Run after cloud_backup_supplier_payments_fixture.sql and migration 20261222113000.
-- All users and business records are synthetic and confined to disposable PostgreSQL.

insert into auth.users(id) values
 ('72000000-0000-4000-8000-000000000001'),
 ('72000000-0000-4000-8000-000000000002'),
 ('72000000-0000-4000-8000-000000000003');

insert into public.businesses(id,name) values
 ('73000000-0000-4000-8000-000000000001','Backup Shop A'),
 ('73000000-0000-4000-8000-000000000002','Backup Shop B');

insert into public.business_members(business_id,user_id,role) values
 ('73000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000001','admin'),
 ('73000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000002','staff'),
 ('73000000-0000-4000-8000-000000000002','72000000-0000-4000-8000-000000000003','admin');

insert into public.supplier_payments(id,business_id,amount,payment_date,note) values
 ('74000000-0000-4000-8000-000000000001','73000000-0000-4000-8000-000000000001',100,'2026-12-01','A-1'),
 ('74000000-0000-4000-8000-000000000002','73000000-0000-4000-8000-000000000001',200,'2026-12-02','A-2'),
 ('74000000-0000-4000-8000-000000000003','73000000-0000-4000-8000-000000000002',999,'2026-12-03','B-secret');

do $privileges$
begin
  if has_table_privilege('authenticated','public.supplier_payments','SELECT') then
    raise exception 'Authenticated users unexpectedly have direct supplier_payments SELECT';
  end if;
  if has_function_privilege('anon','public.export_legacy_supplier_payments_for_backup(uuid,integer,integer)','EXECUTE') then
    raise exception 'Anonymous users unexpectedly can execute the backup RPC';
  end if;
  if not has_function_privilege('authenticated','public.export_legacy_supplier_payments_for_backup(uuid,integer,integer)','EXECUTE') then
    raise exception 'Authenticated users do not have execute privilege on the backup RPC';
  end if;
end;
$privileges$;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','72000000-0000-4000-8000-000000000001',true);

do $admin_export$
declare
  v_count integer;
  v_amount numeric;
begin
  select count(*) into v_count
  from public.export_legacy_supplier_payments_for_backup(
    '73000000-0000-4000-8000-000000000001',1,0
  );
  if v_count <> 1 then raise exception 'Backup RPC first page did not return one row'; end if;

  select amount into v_amount
  from public.export_legacy_supplier_payments_for_backup(
    '73000000-0000-4000-8000-000000000001',1,1
  );
  if v_amount <> 200 then raise exception 'Backup RPC pagination did not return the second row'; end if;

  begin
    perform * from public.export_legacy_supplier_payments_for_backup(
      '73000000-0000-4000-8000-000000000002',500,0
    );
    raise exception 'Admin exported a different business';
  exception when raise_exception then
    if sqlerrm='Admin exported a different business' then raise; end if;
    if position('Only a business admin' in sqlerrm)=0 then raise; end if;
  end;

  begin
    perform * from public.export_legacy_supplier_payments_for_backup(
      '73000000-0000-4000-8000-000000000001',501,0
    );
    raise exception 'Backup RPC accepted an oversized page';
  exception when raise_exception then
    if sqlerrm='Backup RPC accepted an oversized page' then raise; end if;
    if position('page size' in sqlerrm)=0 then raise; end if;
  end;

  begin
    perform * from public.export_legacy_supplier_payments_for_backup(
      '73000000-0000-4000-8000-000000000001',1,50001
    );
    raise exception 'Backup RPC accepted an offset above the export cap';
  exception when raise_exception then
    if sqlerrm='Backup RPC accepted an offset above the export cap' then raise; end if;
    if position('50,000' in sqlerrm)=0 then raise; end if;
  end;

  begin
    perform count(*) from public.supplier_payments;
    raise exception 'Authenticated admin read supplier_payments directly';
  exception when insufficient_privilege then
    null;
  end;
end;
$admin_export$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','72000000-0000-4000-8000-000000000002',true);

do $staff_denied$
begin
  begin
    perform * from public.export_legacy_supplier_payments_for_backup(
      '73000000-0000-4000-8000-000000000001',500,0
    );
    raise exception 'Staff unexpectedly exported supplier payments';
  exception when raise_exception then
    if sqlerrm='Staff unexpectedly exported supplier payments' then raise; end if;
    if position('Only a business admin' in sqlerrm)=0 then raise; end if;
  end;
end;
$staff_denied$;
commit;

select 'Legacy supplier payment backup RPC PostgreSQL checks passed' as result;
