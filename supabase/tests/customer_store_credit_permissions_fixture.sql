-- Disposable PostgreSQL fixture for Customer Store Credit permission migration.
\\ir inventory_permissions_postgres_fixture.sql

-- Minimal transaction RPCs preserve the authorization anchors from production.
create function public.issue_customer_store_credit(
 p_business_id uuid,p_idempotency_key uuid,p_payload jsonb
) returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_branch_id uuid;
begin
 v_branch_id:=nullif(p_payload->>'branch_id','')::uuid;
 if not public.has_branch_access(p_business_id,v_branch_id,'create') then
  raise exception 'Branch create permission required';
 end if;
 return jsonb_build_object('success',true,'action','issue');
end;
$function$;

create function public.redeem_customer_store_credit(
 p_business_id uuid,p_idempotency_key uuid,p_payload jsonb
) returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_branch_id uuid;
begin
 v_branch_id:=nullif(p_payload->>'branch_id','')::uuid;
 if not public.has_branch_access(p_business_id,v_branch_id,'create') then
  raise exception 'Branch create permission required';
 end if;
 return jsonb_build_object('success',true,'action','redeem');
end;
$function$;

revoke all on function public.issue_customer_store_credit(uuid,uuid,jsonb) from public,anon;
revoke all on function public.redeem_customer_store_credit(uuid,uuid,jsonb) from public,anon;
grant execute on function public.issue_customer_store_credit(uuid,uuid,jsonb) to authenticated,service_role;
grant execute on function public.redeem_customer_store_credit(uuid,uuid,jsonb) to authenticated,service_role;
