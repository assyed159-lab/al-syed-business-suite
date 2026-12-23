-- Disposable PostgreSQL fixture for inventory permission migration integration tests.
-- Reuses the stock audit schema, trigger hardening and minimal business fixtures.
\ir stock_transfers_postgres_fixture.sql

create role service_role nologin;
create or replace function auth.role()
returns text language sql stable
as $function$
 select nullif(current_setting('request.jwt.claim.role',true),'');
$function$;

create table public.business_members (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id),
 user_id uuid not null,
 role text not null,
 unique (business_id,user_id)
);

create table public.branch_memberships (
 business_id uuid not null references public.businesses(id),
 branch_id uuid not null,
 user_id uuid not null,
 role text not null,
 permissions jsonb not null default '{}'::jsonb,
 is_active boolean not null default true,
 updated_at timestamptz not null default now(),
 primary key (branch_id,user_id)
);

alter table public.products enable row level security;
grant select on public.products to authenticated;
create policy "Inventory fixture permissive product read"
 on public.products as permissive for select to authenticated using (true);


-- Minimal POS function fixture lets the migration exercise safe, exact source rewrites.
create function public.commit_pos_sale(
 p_business_id uuid,p_idempotency_key uuid,p_payload jsonb
) returns jsonb language plpgsql security definer set search_path='' as $function$
declare
 v_branch_id uuid;
 v_manual_discount numeric:=0;
 v_voucher_discount numeric:=0;
 v_discount numeric:=0;
begin
 v_branch_id:=nullif(p_payload->>'branch_id','')::uuid;
 if v_branch_id is null
    or not public.has_branch_access(p_business_id, v_branch_id, 'create') then
   raise exception 'Branch create permission required';
 end if;
 v_manual_discount:=coalesce(nullif(p_payload->>'manual_discount','')::numeric,0);
 v_discount := round(v_manual_discount + v_voucher_discount, 2);
 return jsonb_build_object('success',true,'discount',v_discount);
end;
$function$;


-- Minimal RPC fixtures retain the exact authorization anchors used by the
-- production definitions; business transaction behavior is intentionally stubbed.
create function public.commit_sales_return(p_business_id uuid,p_idempotency_key uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_branch_id uuid;
begin
 v_branch_id:=nullif(p_payload->>'branch_id','')::uuid;
 if not public.has_branch_access(p_business_id,v_branch_id,'create') then
  raise exception 'Branch create permission required';
 end if;
 return jsonb_build_object('success',true);
end;
$function$;

create function public.confirm_sales_return_refund(p_business_id uuid,p_idempotency_key uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_branch_id uuid; v_return_id uuid;
begin
 v_branch_id:=nullif(p_payload->>'branch_id','')::uuid;
 v_return_id:=nullif(p_payload->>'return_id','')::uuid;
 if v_branch_id is null or v_return_id is null
    or not public.has_branch_access(p_business_id,v_branch_id,'create') then
  raise exception 'Branch permission required';
 end if;
 return jsonb_build_object('success',true);
end;
$function$;

create function public.commit_sales_exchange(p_business_id uuid,p_idempotency_key uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_branch_id uuid;
begin
 v_branch_id:=nullif(p_payload->>'branch_id','')::uuid;
 if not public.has_branch_access(p_business_id,v_branch_id,'create') then
  raise exception 'Branch create permission required';
 end if;
 return jsonb_build_object('success',true);
end;
$function$;
