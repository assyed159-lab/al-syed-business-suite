-- Make daily cash closing safe to retry after a lost network response.
-- The natural idempotency key is business + branch + local closing date.
-- Exact counted balances and note replay the original immutable snapshot;
-- a changed payload is rejected rather than creating or mutating a second close.

create or replace function public.close_cash_register_day(
  p_business_id uuid,
  p_branch_id uuid,
  p_closing_date date,
  p_counted_balances jsonb,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_system jsonb;
  v_variances jsonb := '{}'::jsonb;
  v_counts jsonb := '{}'::jsonb;
  v_total numeric(18,2) := 0;
  v_method text;
  v_count numeric(18,2);
  v_system_amount numeric(18,2);
  v_existing public.cash_register_closings%rowtype;
  v_id uuid;
  v_note text := nullif(pg_catalog.btrim(coalesce(p_note,'')), '');
begin
  if v_user is null then
    raise exception 'Authentication required';
  end if;
  if p_business_id is null or p_branch_id is null or p_closing_date is null
     or p_counted_balances is null or jsonb_typeof(p_counted_balances) <> 'object' then
    raise exception 'Branch, closing date and counted balances are required';
  end if;
  if p_closing_date > (pg_catalog.now() at time zone 'Asia/Karachi')::date then
    raise exception 'Future date ki closing nahi ho sakti';
  end if;
  if pg_catalog.length(coalesce(v_note,'')) > 1000 then
    raise exception 'Closing note is too long';
  end if;
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only a business admin can close the register';
  end if;
  if not public.has_branch_access(p_business_id,p_branch_id,'view') then
    raise exception 'Branch view permission required';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      p_business_id::text || ':' || p_branch_id::text || ':' || p_closing_date::text,
      0
    )
  );

  -- Normalize and validate the caller payload before checking for an existing
  -- close. This lets an exact retry replay even if the cash ledger changed later.
  if not (p_counted_balances ? 'cash') then
    raise exception 'Physical cash count is required for daily closing';
  end if;

  for v_method in select jsonb_object_keys(p_counted_balances) loop
    if v_method not in ('cash','jazzcash','easypaisa','bank','card','other') then
      raise exception 'Unsupported counted payment method: %', v_method;
    end if;
    begin
      v_count := (p_counted_balances ->> v_method)::numeric;
    exception when others then
      raise exception 'Counted balance must be numeric for %', v_method;
    end;
    if v_count is null or v_count < 0 or v_count > 999999999999 then
      raise exception 'Invalid counted balance for %', v_method;
    end if;
    v_counts := v_counts || pg_catalog.jsonb_build_object(v_method, round(v_count,2));
  end loop;

  select * into v_existing
  from public.cash_register_closings
  where business_id = p_business_id
    and branch_id = p_branch_id
    and closing_date = p_closing_date
  for update;

  if found then
    if v_existing.counted_balances <> v_counts
       or coalesce(v_existing.note,'') <> coalesce(v_note,'') then
      raise exception 'A closing already exists for this date with a different payload';
    end if;

    return pg_catalog.jsonb_build_object(
      'success', true,
      'replayed', true,
      'closing_id', v_existing.id,
      'closing_date', v_existing.closing_date,
      'system_balances', v_existing.system_balances,
      'counted_balances', v_existing.counted_balances,
      'variances', v_existing.variances,
      'total_variance', v_existing.total_variance
    );
  end if;

  select coalesce(pg_catalog.jsonb_object_agg(payment_method,balance),'{}'::jsonb)
  into v_system
  from (
    select lower(pg_catalog.btrim(payment_method)) as payment_method,
      round(coalesce(sum(case when direction='in' then amount else -amount end),0),2) as balance
    from public.cash_ledger_entries
    where business_id = p_business_id
      and branch_id = p_branch_id
      and occurred_at < ((p_closing_date + 1)::timestamp at time zone 'Asia/Karachi')
    group by lower(pg_catalog.btrim(payment_method))
  ) x;

  for v_method in select jsonb_object_keys(v_system) loop
    if coalesce((v_system ->> v_method)::numeric,0) <> 0
       and not (v_counts ? v_method) then
      raise exception 'Counted amount is required for active account: %', v_method;
    end if;
  end loop;

  for v_method in select jsonb_object_keys(v_counts) loop
    v_count := (v_counts ->> v_method)::numeric;
    v_system_amount := coalesce((v_system ->> v_method)::numeric,0);
    v_variances := v_variances || pg_catalog.jsonb_build_object(
      v_method, round(v_count - v_system_amount,2)
    );
    v_total := v_total + abs(round(v_count - v_system_amount,2));
  end loop;

  insert into public.cash_register_closings(
    business_id,branch_id,closing_date,system_balances,counted_balances,
    variances,total_variance,note,closed_by
  ) values (
    p_business_id,p_branch_id,p_closing_date,v_system,v_counts,v_variances,
    round(v_total,2),v_note,v_user
  ) returning id into v_id;

  return pg_catalog.jsonb_build_object(
    'success', true,
    'replayed', false,
    'closing_id', v_id,
    'closing_date', p_closing_date,
    'system_balances', v_system,
    'counted_balances', v_counts,
    'variances', v_variances,
    'total_variance', round(v_total,2)
  );
end;
$function$;

revoke all on function public.close_cash_register_day(uuid,uuid,date,jsonb,text)
  from public, anon;
grant execute on function public.close_cash_register_day(uuid,uuid,date,jsonb,text)
  to authenticated;
