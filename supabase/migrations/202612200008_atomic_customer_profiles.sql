alter table public.customers
  add column if not exists idempotency_key uuid;

create unique index if not exists customers_business_idempotency_unique
  on public.customers(business_id,idempotency_key)
  where idempotency_key is not null;

create or replace function public.commit_customer_profile(
  p_business_id uuid,
  p_idempotency_key uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_branch_id uuid;
  v_customer_id uuid;
  v_name text;
  v_phone text;
  v_address text;
  v_membership text;
  v_notes text;
  v_existing public.customers%rowtype;
  v_saved_id uuid;
  v_action text;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_business_id is null or p_idempotency_key is null
     or coalesce(jsonb_typeof(p_payload),'') <> 'object' then
    raise exception 'Invalid customer profile request';
  end if;

  v_action := lower(coalesce(p_payload->>'action','create'));
  v_branch_id := nullif(p_payload->>'branch_id','')::uuid;
  v_customer_id := nullif(p_payload->>'customer_id','')::uuid;
  v_name := nullif(pg_catalog.btrim(coalesce(p_payload->>'name','')),'');
  v_phone := nullif(pg_catalog.btrim(coalesce(p_payload->>'phone','')),'');
  v_address := nullif(pg_catalog.btrim(coalesce(p_payload->>'address','')),'');
  v_membership := coalesce(nullif(pg_catalog.btrim(coalesce(p_payload->>'membership','')),''),'Basic');
  v_notes := nullif(pg_catalog.btrim(coalesce(p_payload->>'notes','')),'');

  if v_branch_id is null or v_name is null
     or pg_catalog.length(v_name)>160
     or pg_catalog.length(coalesce(v_phone,''))>40
     or pg_catalog.length(coalesce(v_address,''))>500
     or pg_catalog.length(coalesce(v_notes,''))>2000
     or v_membership not in ('Basic','Silver','Gold','Platinum') then
    raise exception 'Invalid customer profile fields';
  end if;
  if v_action not in ('create','update') then raise exception 'Unsupported customer action'; end if;

  if v_action='create' then
    if v_customer_id is not null then raise exception 'New customer cannot supply an existing ID'; end if;
    if not public.has_branch_access(p_business_id,v_branch_id,'create') then
      raise exception 'Branch create permission required';
    end if;
  else
    if v_customer_id is null then raise exception 'Customer ID is required for update'; end if;
    if not public.has_branch_access(p_business_id,v_branch_id,'edit') then
      raise exception 'Branch edit permission required';
    end if;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_business_id::text || ':' || p_idempotency_key::text,0)
  );

  select c.* into v_existing
  from public.customers c
  where c.business_id=p_business_id and c.idempotency_key=p_idempotency_key;
  if found then
    if v_existing.branch_id <> v_branch_id
       or v_existing.name <> v_name
       or coalesce(v_existing.phone,'') <> coalesce(v_phone,'')
       or coalesce(v_existing.address,'') <> coalesce(v_address,'')
       or coalesce(v_existing.membership,'Basic') <> v_membership
       or coalesce(v_existing.notes,'') <> coalesce(v_notes,'') then
      raise exception 'Idempotency key was already used for a different customer profile';
    end if;
    return jsonb_build_object('success',true,'customer_id',v_existing.id,'replayed',true);
  end if;

  if v_phone is not null then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(p_business_id::text || ':' || v_branch_id::text || ':' || regexp_replace(v_phone,'[^0-9]','','g'),1)
    );
    if exists(
      select 1 from public.customers c
      where c.business_id=p_business_id and c.branch_id=v_branch_id
        and c.id <> coalesce(v_customer_id,'00000000-0000-0000-0000-000000000000'::uuid)
        and regexp_replace(coalesce(c.phone,''),'[^0-9]','','g')=regexp_replace(v_phone,'[^0-9]','','g')
    ) then
      raise exception 'This phone number is already registered to another customer';
    end if;
  end if;

  if v_action='create' then
    insert into public.customers(
      business_id,branch_id,name,phone,address,membership,notes,idempotency_key
    ) values (
      p_business_id,v_branch_id,v_name,v_phone,v_address,v_membership,v_notes,p_idempotency_key
    ) returning id into v_saved_id;
  else
    update public.customers c
    set name=v_name,phone=v_phone,address=v_address,membership=v_membership,
        notes=v_notes,idempotency_key=p_idempotency_key
    where c.id=v_customer_id and c.business_id=p_business_id and c.branch_id=v_branch_id
    returning c.id into v_saved_id;
    if v_saved_id is null then raise exception 'Customer not found in selected branch'; end if;
  end if;

  return jsonb_build_object('success',true,'customer_id',v_saved_id,'replayed',false);
end;
$function$;

revoke all on function public.commit_customer_profile(uuid,uuid,jsonb) from public,anon;
grant execute on function public.commit_customer_profile(uuid,uuid,jsonb) to authenticated;

drop policy if exists "Branch members can create customers" on public.customers;
drop policy if exists "Branch members can delete customers" on public.customers;
drop policy if exists "Branch members can edit customers" on public.customers;
drop policy if exists "customers_admin_delete" on public.customers;
drop policy if exists "customers_member_insert" on public.customers;
drop policy if exists "customers_member_update" on public.customers;
drop policy if exists "customers_member_select" on public.customers;
drop policy if exists "Branch members can view customers" on public.customers;

revoke insert,update,delete on public.customers from anon,authenticated;
grant select on public.customers to authenticated;

create policy "customers_branch_select"
on public.customers for select to authenticated
using (public.has_branch_access(business_id,branch_id,'view'));

comment on function public.commit_customer_profile(uuid,uuid,jsonb) is
  'Creates or updates branch-scoped customer profiles with idempotency and phone duplicate protection.';
