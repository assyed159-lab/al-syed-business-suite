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


-- Minimal voucher tables exercise module-specific RLS without production data.
create table public.vouchers (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 branch_id uuid not null,
 code text not null,
 discount_type text not null default 'fixed',
 discount_value numeric(14,2) not null default 10,
 min_purchase numeric(14,2) not null default 0,
 max_uses integer,
 used_count integer not null default 0,
 expires_on date,
 is_active boolean not null default true,
 created_at timestamptz not null default now()
);
create table public.voucher_redemptions (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 branch_id uuid not null,
 voucher_id uuid not null,
 sale_id uuid not null,
 code text not null
);
alter table public.vouchers enable row level security;
alter table public.voucher_redemptions enable row level security;
grant select, insert, update, delete on public.vouchers to authenticated;
grant select on public.voucher_redemptions to authenticated;
grant select on public.voucher_redemptions to authenticated;
insert into public.vouchers(business_id,branch_id,code)
values('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','STAFF10');
insert into public.voucher_redemptions(business_id,branch_id,voucher_id,sale_id,code)
select '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',id,gen_random_uuid(),'STAFF10'
from public.vouchers where code='STAFF10';

-- Minimal POS function fixture lets the migration exercise safe, exact source rewrites.
create function public.commit_pos_sale(
 p_business_id uuid,p_idempotency_key uuid,p_payload jsonb
) returns jsonb language plpgsql security definer set search_path='' as $function$
declare
 v_branch_id uuid;
 v_manual_discount numeric:=0;
 v_voucher_discount numeric:=0;
 v_discount numeric:=0;
 v_voucher_code text;
begin
 v_branch_id:=nullif(p_payload->>'branch_id','')::uuid;
 if v_branch_id is null
    or not public.has_branch_access(p_business_id, v_branch_id, 'create') then
   raise exception 'Branch create permission required';
 end if;
 v_manual_discount:=coalesce(nullif(p_payload->>'manual_discount','')::numeric,0);
 v_voucher_code:=nullif(p_payload->>'voucher_code','');
 if v_voucher_code is not null then
  null;
 end if;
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




create function public.commit_purchase(p_business_id uuid,p_idempotency_key uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_branch_id uuid; v_paid numeric:=0; v_total numeric:=100; v_remaining numeric;
begin
 v_branch_id:=nullif(p_payload->>'branch_id','')::uuid;
 if v_branch_id is null or not public.has_branch_access(p_business_id, v_branch_id, 'create') then
  raise exception 'Branch create permission required';
 end if;
 v_paid:=coalesce(nullif(p_payload->>'paid','')::numeric,0);
 if v_paid>v_total then raise exception 'Paid amount cannot exceed purchase total'; end if;
 v_remaining := greatest(v_total - v_paid, 0);
 if v_paid > 0 then
  return jsonb_build_object('success',true,'paid',v_paid);
 end if;
 return jsonb_build_object('success',true,'paid',v_paid);
end;
$function$;

create function public.commit_expense(p_business_id uuid,p_idempotency_key uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_branch_id uuid;
begin
 v_branch_id:=nullif(p_payload->>'branch_id','')::uuid;
 if v_branch_id is null then raise exception 'Branch is required'; end if;
 if not public.has_branch_access(p_business_id,v_branch_id,'create') then
  raise exception 'Branch create permission required';
 end if;
 return jsonb_build_object('success',true);
end;
$function$;

create function public.commit_supplier_payment(p_business_id uuid,p_idempotency_key uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_branch_id uuid;
begin
 v_branch_id:=nullif(p_payload->>'branch_id','')::uuid;
 if v_branch_id is null then raise exception 'Branch is required'; end if;
 if not public.has_branch_access(p_business_id,v_branch_id,'create') then
  raise exception 'Branch create permission required';
 end if;
 return jsonb_build_object('success',true);
end;
$function$;

create function public.commit_customer_payment(p_business_id uuid,p_idempotency_key uuid,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_branch_id uuid;
begin
 v_branch_id:=nullif(p_payload->>'branch_id','')::uuid;
 if v_branch_id is null then raise exception 'Branch is required'; end if;
 if not public.has_branch_access(p_business_id,v_branch_id,'create') then
  raise exception 'Branch create permission required';
 end if;
 return jsonb_build_object('success',true);
end;
$function$;



-- Minimal Cash Register fixture with the same authorization anchors as production RPCs.
create table public.cash_register_transactions (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 branch_id uuid not null,
 transaction_type text not null check (transaction_type in ('cash_in','cash_out')),
 amount numeric(14,2) not null,
 reason text not null,
 notes text,
 status text not null default 'pending',
 created_by uuid not null,
 created_at timestamptz not null default now(),
 reviewed_by uuid,
 reviewed_at timestamptz,
 review_note text
);
alter table public.cash_register_transactions enable row level security;
grant select on public.cash_register_transactions to authenticated;
create policy "Branch access permits scoped cash register reads"
 on public.cash_register_transactions as permissive for select to authenticated
 using (public.has_branch_access(business_id,branch_id,'view'));
create policy "Branch members can view cash register transactions"
 on public.cash_register_transactions as restrictive for select to public
 using (public.has_branch_access(business_id,branch_id,'view'));

create table public.cash_ledger_entries (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 branch_id uuid not null,
 entry_type text not null,
 direction text not null,
 amount numeric(14,2) not null,
 payment_method text not null,
 source_table text,
 source_id uuid,
 idempotency_key uuid,
 created_by uuid,
 occurred_at timestamptz,
 reference text,
 party_label text,
 metadata jsonb
);

create function public.create_cash_register_request(
 p_business_id uuid,p_branch_id uuid,p_transaction_type text,p_amount numeric,p_reason text,p_notes text default null
) returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_id uuid;
begin
 if not public.has_branch_access(p_business_id,p_branch_id,'create') then
  raise exception 'Branch create permission required';
 end if;
 insert into public.cash_register_transactions(business_id,branch_id,transaction_type,amount,reason,notes,status,created_by)
 values(p_business_id,p_branch_id,p_transaction_type,p_amount,p_reason,p_notes,'pending',auth.uid())
 returning id into v_id;
 return jsonb_build_object('success',true,'request_id',v_id,'status','pending');
end;
$function$;

create function public.review_cash_register_request(
 p_business_id uuid,p_request_id uuid,p_status text,p_review_note text default null
) returns jsonb language plpgsql security definer set search_path='' as $function$
declare v_request public.cash_register_transactions%rowtype; v_ledger_id uuid;
begin
 if not public.is_business_admin(p_business_id) then
  raise exception 'Only a business admin can review cash movements';
 end if;
 select c.* into v_request from public.cash_register_transactions c
 where c.id=p_request_id and c.business_id=p_business_id for update;
 if not found then raise exception 'Cash request not found'; end if;
 update public.cash_register_transactions set status=p_status,reviewed_by=auth.uid(),
  reviewed_at=now(),review_note=p_review_note where id=p_request_id;
 if p_status='approved' then
  insert into public.cash_ledger_entries(
   business_id,branch_id,entry_type,direction,amount,payment_method,source_table,source_id,
   idempotency_key,created_by,occurred_at,reference,party_label,metadata
  ) values(
   p_business_id,v_request.branch_id,
   case when v_request.transaction_type='cash_in' then 'approved_cash_in' else 'approved_cash_out' end,
   case when v_request.transaction_type='cash_in' then 'in' else 'out' end,
   v_request.amount,'cash','cash_register_transactions',p_request_id,gen_random_uuid(),
   auth.uid(),now(),v_request.reason,v_request.created_by::text,'{}'::jsonb
  ) returning id into v_ledger_id;
 end if;
 return jsonb_build_object('success',true,'request_id',p_request_id,'status',p_status,'ledger_entry_id',v_ledger_id);
end;
$function$;

