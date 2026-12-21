-- One-time branch opening balances, posted only through an admin RPC.
-- Existing ledger entries are never rewritten.
create unique index if not exists cash_ledger_one_opening_balance_per_method_uidx
  on public.cash_ledger_entries (business_id, branch_id, lower(btrim(payment_method)))
  where entry_type = 'opening_balance';

create or replace function public.create_cash_opening_balance(
  p_business_id uuid,
  p_branch_id uuid,
  p_payment_method text,
  p_amount numeric,
  p_idempotency_key uuid,
  p_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_method text := lower(pg_catalog.btrim(coalesce(p_payment_method,'')));
  v_existing public.cash_ledger_entries%rowtype;
  v_entry_id uuid;
  v_source_id uuid := gen_random_uuid();
  v_reference text := nullif(pg_catalog.btrim(coalesce(p_reference,'')), '');
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_business_id is null or p_branch_id is null or p_idempotency_key is null
     or p_amount is null or p_amount <= 0 or p_amount > 999999999999 then
    raise exception 'Valid branch, idempotency key and positive opening amount are required';
  end if;
  if v_method not in ('cash','jazzcash','easypaisa','bank','card','other') then
    raise exception 'Unsupported opening balance payment method';
  end if;
  if pg_catalog.length(coalesce(v_reference,'')) > 160 then
    raise exception 'Opening balance reference is too long';
  end if;
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only a business admin can record opening balances';
  end if;
  if not public.has_branch_access(p_business_id,p_branch_id,'create') then
    raise exception 'Branch create permission required';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_business_id::text||':'||p_branch_id::text||':'||v_method,0)
  );

  select * into v_existing
  from public.cash_ledger_entries
  where business_id=p_business_id and idempotency_key=p_idempotency_key;

  if found then
    if v_existing.branch_id<>p_branch_id or v_existing.entry_type<>'opening_balance'
       or lower(pg_catalog.btrim(v_existing.payment_method))<>v_method
       or v_existing.amount<>p_amount then
      raise exception 'Idempotency key was already used for a different ledger event';
    end if;
    return jsonb_build_object('success',true,'entry_id',v_existing.id,'replayed',true);
  end if;

  select * into v_existing
  from public.cash_ledger_entries
  where business_id=p_business_id and branch_id=p_branch_id
    and entry_type='opening_balance'
    and lower(pg_catalog.btrim(payment_method))=v_method
  limit 1;

  if found then
    raise exception 'Opening balance already exists for this branch and payment method. Use an audited reversal before correction.';
  end if;

  insert into public.cash_ledger_entries(
    business_id,branch_id,entry_type,direction,amount,payment_method,
    source_table,source_id,idempotency_key,created_by,occurred_at,
    reference,party_label,metadata
  ) values (
    p_business_id,p_branch_id,'opening_balance','in',round(p_amount,2),v_method,
    'cash_opening_balances',v_source_id,p_idempotency_key,v_user_id,pg_catalog.now(),
    v_reference,'Opening Balance',
    jsonb_build_object('recorded_by',v_user_id,'opening_balance',true)
  ) returning id into v_entry_id;

  return jsonb_build_object('success',true,'entry_id',v_entry_id,'replayed',false);
end;
$function$;

revoke all on function public.create_cash_opening_balance(uuid,uuid,text,numeric,uuid,text) from public,anon;
grant execute on function public.create_cash_opening_balance(uuid,uuid,text,numeric,uuid,text) to authenticated;
