-- Server-side summary for the append-only ledger.
-- Reads every ledger row; avoids client-side 5,000-row truncation.
create or replace function public.get_cash_ledger_summary(
  p_business_id uuid,
  p_branch_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_methods jsonb;
  v_totals jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_business_id is null or p_branch_id is null
     or not public.has_branch_access(p_business_id, p_branch_id, 'view') then
    raise exception 'Branch view permission required';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'payment_method', x.payment_method,
        'money_in', x.money_in,
        'money_out', x.money_out,
        'balance', x.balance,
        'entry_count', x.entry_count
      ) order by x.payment_method
    ), '[]'::jsonb
  )
  into v_methods
  from (
    select lower(btrim(payment_method)) as payment_method,
      round(coalesce(sum(amount) filter (where direction='in'),0),2) as money_in,
      round(coalesce(sum(amount) filter (where direction='out'),0),2) as money_out,
      round(coalesce(sum(case when direction='in' then amount else -amount end),0),2) as balance,
      count(*)::bigint as entry_count
    from public.cash_ledger_entries
    where business_id=p_business_id and branch_id=p_branch_id
    group by lower(btrim(payment_method))
  ) x;

  select jsonb_build_object(
    'money_in', round(coalesce(sum(amount) filter (where direction='in'),0),2),
    'money_out', round(coalesce(sum(amount) filter (where direction='out'),0),2),
    'balance', round(coalesce(sum(case when direction='in' then amount else -amount end),0),2),
    'entry_count', count(*)::bigint
  )
  into v_totals
  from public.cash_ledger_entries
  where business_id=p_business_id and branch_id=p_branch_id;

  return jsonb_build_object(
    'business_id',p_business_id,
    'branch_id',p_branch_id,
    'methods',v_methods,
    'totals',v_totals
  );
end;
$function$;

revoke all on function public.get_cash_ledger_summary(uuid,uuid) from public, anon;
grant execute on function public.get_cash_ledger_summary(uuid,uuid) to authenticated;
