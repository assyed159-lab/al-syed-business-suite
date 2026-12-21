create table if not exists public.cash_register_closings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  branch_id uuid not null,
  closing_date date not null,
  system_balances jsonb not null,
  counted_balances jsonb not null,
  variances jsonb not null,
  total_variance numeric(18,2) not null,
  note text,
  closed_by uuid not null default auth.uid(),
  closed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint cash_register_closings_unique_day unique (business_id,branch_id,closing_date),
  constraint cash_register_closings_json_objects check (
    jsonb_typeof(system_balances)='object'
    and jsonb_typeof(counted_balances)='object'
    and jsonb_typeof(variances)='object'
  )
);
alter table public.cash_register_closings enable row level security;
drop policy if exists cash_register_closings_branch_read on public.cash_register_closings;
create policy cash_register_closings_branch_read on public.cash_register_closings
for select to authenticated using (public.has_branch_access(business_id,branch_id,'view'));
revoke insert,update,delete on public.cash_register_closings from anon,authenticated;
grant select on public.cash_register_closings to authenticated;

create or replace function public.close_cash_register_day(
  p_business_id uuid,p_branch_id uuid,p_closing_date date,
  p_counted_balances jsonb,p_note text default null
)
returns jsonb language plpgsql security definer set search_path=''
as $function$
declare
  v_user uuid:=auth.uid();
  v_system jsonb;
  v_variances jsonb:='{}'::jsonb;
  v_counts jsonb:='{}'::jsonb;
  v_total numeric(18,2):=0;
  v_method text;
  v_count numeric(18,2);
  v_system_amount numeric(18,2);
  v_existing public.cash_register_closings%rowtype;
  v_id uuid;
  v_note text:=nullif(pg_catalog.btrim(coalesce(p_note,'')),'');
begin
  if v_user is null then raise exception 'Authentication required'; end if;
  if p_business_id is null or p_branch_id is null or p_closing_date is null
     or p_counted_balances is null or jsonb_typeof(p_counted_balances)<>'object' then
    raise exception 'Branch, closing date and counted balances are required';
  end if;
  if p_closing_date > (pg_catalog.now() at time zone 'Asia/Karachi')::date then
    raise exception 'Future date ki closing nahi ho sakti';
  end if;
  if pg_catalog.length(coalesce(v_note,''))>1000 then raise exception 'Closing note is too long'; end if;
  if not public.is_business_admin(p_business_id) then raise exception 'Only a business admin can close the register'; end if;
  if not public.has_branch_access(p_business_id,p_branch_id,'view') then raise exception 'Branch view permission required'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_business_id::text||':'||p_branch_id::text||':'||p_closing_date::text,0));
  select * into v_existing from public.cash_register_closings
   where business_id=p_business_id and branch_id=p_branch_id and closing_date=p_closing_date;
  if found then raise exception 'This branch already has a closing record for the selected date'; end if;

  select coalesce(jsonb_object_agg(payment_method,balance),'{}'::jsonb)
  into v_system
  from (
    select lower(pg_catalog.btrim(payment_method)) payment_method,
      round(coalesce(sum(case when direction='in' then amount else -amount end),0),2) balance
    from public.cash_ledger_entries
    where business_id=p_business_id and branch_id=p_branch_id
      and occurred_at < ((p_closing_date + 1)::timestamp at time zone 'Asia/Karachi')
    group by lower(pg_catalog.btrim(payment_method))
  ) x;

  if not (p_counted_balances ? 'cash') then
    raise exception 'Physical cash count is required for daily closing';
  end if;

  for v_method in select jsonb_object_keys(v_system) loop
    if coalesce((v_system->>v_method)::numeric,0)<>0 and not (p_counted_balances ? v_method) then
      raise exception 'Counted amount is required for active account: %',v_method;
    end if;
  end loop;

  for v_method in select jsonb_object_keys(p_counted_balances) loop
    if v_method not in ('cash','jazzcash','easypaisa','bank','card','other') then
      raise exception 'Unsupported counted payment method: %',v_method;
    end if;
    begin v_count:=(p_counted_balances->>v_method)::numeric;
    exception when others then raise exception 'Counted balance must be numeric for %',v_method; end;
    if v_count is null or v_count<0 or v_count>999999999999 then raise exception 'Invalid counted balance for %',v_method; end if;
    v_count:=round(v_count,2);
    v_system_amount:=coalesce((v_system->>v_method)::numeric,0);
    v_counts:=v_counts||jsonb_build_object(v_method,v_count);
    v_variances:=v_variances||jsonb_build_object(v_method,round(v_count-v_system_amount,2));
    v_total:=v_total+abs(round(v_count-v_system_amount,2));
  end loop;

  insert into public.cash_register_closings(
    business_id,branch_id,closing_date,system_balances,counted_balances,variances,total_variance,note,closed_by
  ) values (
    p_business_id,p_branch_id,p_closing_date,v_system,v_counts,v_variances,round(v_total,2),v_note,v_user
  ) returning id into v_id;

  return jsonb_build_object('success',true,'closing_id',v_id,'closing_date',p_closing_date,
    'system_balances',v_system,'counted_balances',v_counts,'variances',v_variances,
    'total_variance',round(v_total,2));
end;
$function$;
revoke all on function public.close_cash_register_day(uuid,uuid,date,jsonb,text) from public,anon;
grant execute on function public.close_cash_register_day(uuid,uuid,date,jsonb,text) to authenticated;
