-- Run after the support_tickets migration in a disposable Supabase-compatible PostgreSQL database.
insert into auth.users(id) values
 ('72000000-0000-4000-8000-000000000001'),
 ('72000000-0000-4000-8000-000000000002'),
 ('72000000-0000-4000-8000-000000000003');
insert into public.businesses(id,name) values
 ('73000000-0000-4000-8000-000000000001','Support Test Shop A'),
 ('73000000-0000-4000-8000-000000000002','Support Test Shop B');
insert into public.business_members(business_id,user_id,role) values
 ('73000000-0000-4000-8000-000000000001','72000000-0000-4000-8000-000000000001','admin'),
 ('73000000-0000-4000-8000-000000000002','72000000-0000-4000-8000-000000000002','admin');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','72000000-0000-4000-8000-000000000001',true);
do $submit_own$
declare v_id uuid;
begin
  insert into public.support_tickets(business_id,created_by,requester_name,requester_contact,subject,message)
  values ('73000000-0000-4000-8000-000000000001',auth.uid(),'Shop A Owner','03000000000','Login help','Cannot login')
  returning id into v_id;
  if v_id is null then raise exception 'Business member could not create a ticket'; end if;
  if (select count(*) from public.support_tickets) <> 1 then raise exception 'Submitter cannot read their own ticket'; end if;
end;
$submit_own$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','72000000-0000-4000-8000-000000000002',true);
do $cross_business_isolation$
declare v_count integer;
begin
  select count(*) into v_count from public.support_tickets;
  if v_count <> 0 then raise exception 'A different business read another business ticket'; end if;
end;
$cross_business_isolation$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"72000000-0000-4000-8000-000000000003","app_metadata":{"platform_admin":true}}',true);
do $platform_admin_access$
declare v_count integer; v_updated integer;
begin
  select count(*) into v_count from public.support_tickets;
  if v_count <> 1 then raise exception 'Verified platform admin could not read all tickets'; end if;
  update public.support_tickets set status='resolved' where business_id='73000000-0000-4000-8000-000000000001';
  get diagnostics v_updated = row_count;
  if v_updated <> 1 then raise exception 'Verified platform admin could not update ticket'; end if;
end;
$platform_admin_access$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','72000000-0000-4000-8000-000000000002',true);
do $cross_business_write_denied$
begin
  begin
    insert into public.support_tickets(business_id,created_by,requester_name,requester_contact,subject,message)
    values ('73000000-0000-4000-8000-000000000001',auth.uid(),'Shop B Owner','03000000001','Bad access','Attempt');
    raise exception 'Cross-business ticket insertion unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
end;
$cross_business_write_denied$;
commit;

select 'Support ticket RLS isolation and platform-admin checks passed' as result;
