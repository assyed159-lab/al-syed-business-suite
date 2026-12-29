-- Disposable PostgreSQL fixture for the legacy business-creation RPC ACL migration.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;
create table public.businesses(id uuid primary key default gen_random_uuid(), name text not null);
create table public.business_members(business_id uuid not null references public.businesses(id), user_id uuid not null, role text not null);
create function public.create_business(business_name text)
returns uuid language plpgsql security definer set search_path=''
as $function$
declare
  new_business_id uuid;
  current_user_id uuid;
begin
  current_user_id := auth.uid();
  if current_user_id is null then raise exception 'You must be logged in to create a business.'; end if;
  if business_name is null or length(trim(business_name))=0 then raise exception 'Business name is required.'; end if;
  insert into public.businesses(name) values(trim(business_name)) returning id into new_business_id;
  insert into public.business_members(business_id,user_id,role) values(new_business_id,current_user_id,'admin');
  return new_business_id;
end;
$function$;
