insert into public.business_subscription_entitlements
  (business_id, plan_code, status, starts_at, ends_at, white_label_enabled)
values
  ('10000000-0000-4000-8000-000000000001', 'pro', 'active', now() - interval '1 day', now() + interval '1 day', true);

set role authenticated;
select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000001', false);

do $test$
declare
  v_count integer;
begin
  if (select count(*) from public.business_subscription_entitlements) <> 1 then
    raise exception 'Business admin cannot read own entitlement';
  end if;

  begin
    insert into public.business_subscription_entitlements
      (business_id, plan_code, status, white_label_enabled)
    values
      ('10000000-0000-4000-8000-000000000001', 'self_granted', 'active', true);
    raise exception 'Authenticated client unexpectedly granted a paid entitlement';
  exception when insufficient_privilege then
    null;
  end;

  insert into public.business_branding (business_id, logo_path)
  values ('10000000-0000-4000-8000-000000000001',
          '10000000-0000-4000-8000-000000000001/logo/first-logo.png');

  begin
    insert into storage.objects (bucket_id, name)
    values ('business-logos', '10000000-0000-4000-8000-000000000002/logo/cross-tenant.png');
    raise exception 'Cross-business logo upload unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end;
$test$;

reset role;
-- Simulate the trusted Edge Function's service-role write after image normalization.
set role service_role;
insert into storage.objects (bucket_id, name)
values ('business-logos', '10000000-0000-4000-8000-000000000001/logo/first-logo.png');
reset role;

-- Direct authenticated Storage uploads must be denied; only the trusted Edge Function
-- uses the service role after raster decode/re-encode validation.
set role authenticated;
select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000001', false);
do $direct_upload_test$
begin
  begin
    insert into storage.objects (bucket_id, name)
    values ('business-logos', '10000000-0000-4000-8000-000000000001/logo/direct-bypass.png');
    raise exception 'Authenticated client unexpectedly bypassed sanitized logo upload';
  exception when insufficient_privilege then
    null;
  end;
end;
$direct_upload_test$;
reset role;


update public.business_subscription_entitlements
set ends_at = now() - interval '1 second'
where business_id = '10000000-0000-4000-8000-000000000001';

set role authenticated;
select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000001', false);

do $expiry_test$
declare
  v_count integer;
begin
  -- Clear the customer-facing reference after expiry; the business admin can
  -- still list/delete only objects inside this business's logo folder.
  update public.business_branding
  set logo_path = null, updated_at = now()
  where business_id = '10000000-0000-4000-8000-000000000001';
  get diagnostics v_count = row_count;
  if v_count <> 1 then
    raise exception 'Business admin could not clear an expired logo reference';
  end if;

  update public.business_branding
  set logo_path = '10000000-0000-4000-8000-000000000001/logo/renewed.png'
  where business_id = '10000000-0000-4000-8000-000000000001';
  get diagnostics v_count = row_count;
  if v_count <> 0 then
    raise exception 'Expired entitlement unexpectedly allowed a new logo path';
  end if;

  delete from storage.objects
  where bucket_id = 'business-logos'
    and name = '10000000-0000-4000-8000-000000000001/logo/first-logo.png';
  get diagnostics v_count = row_count;
  if v_count <> 1 then
    raise exception 'Business admin could not clean up logo storage after expiry (folders=%, admin=%, role=%, uid=%, delete_grant=%)',
      storage.foldername('10000000-0000-4000-8000-000000000001/logo/first-logo.png'),
      public.is_business_admin('10000000-0000-4000-8000-000000000001'),
      current_user,
      auth.uid(),
      has_table_privilege(current_user, 'storage.objects', 'DELETE');
  end if;
end;
$expiry_test$;

select 'Paid white-label branding RLS and Storage policy checks passed' as result;
