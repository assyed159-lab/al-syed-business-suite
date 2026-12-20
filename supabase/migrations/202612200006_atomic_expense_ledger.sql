alter table public.expenses
  add column if not exists idempotency_key uuid;

create unique index if not exists expenses_business_idempotency_unique
  on public.expenses(business_id,idempotency_key)
  where idempotency_key is not null;

alter table public.cash_ledger_entries
  drop constraint if exists cash_ledger_entries_entry_type_check;

alter table public.cash_ledger_entries
  add constraint cash_ledger_entries_entry_type_check
  check (entry_type = any (array[
    'sale_receipt','customer_collection','customer_refund','purchase_payment',
    'supplier_payment','approved_cash_in','approved_cash_out','opening_balance',
    'closing_adjustment','reversal','expense_payment'
  ]));

create or replace function public.commit_expense(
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
  v_category text;
  v_description text;
  v_amount numeric(14,2);
  v_expense_date date;
  v_payment_method text;
  v_existing public.expenses%rowtype;
  v_expense_id uuid;
  v_ledger_id uuid;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_business_id is null or p_idempotency_key is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Invalid expense request';
  end if;

  v_branch_id := nullif(p_payload->>'branch_id','')::uuid;
  v_category := nullif(pg_catalog.btrim(coalesce(p_payload->>'category','')),'');
  v_description := nullif(pg_catalog.btrim(coalesce(p_payload->>'description','')),'');
  v_amount := nullif(p_payload->>'amount','')::numeric;
  v_expense_date := coalesce(nullif(p_payload->>'expense_date','')::date,current_date);
  v_payment_method := case lower(pg_catalog.btrim(coalesce(p_payload->>'payment_method','cash')))
    when 'cash' then 'cash'
    when 'jazzcash' then 'jazzcash'
    when 'easypaisa' then 'easypaisa'
    when 'bank' then 'bank'
    when 'card' then 'card'
    else 'other'
  end;

  if v_branch_id is null or v_category is null or v_description is null
     or v_amount is null or v_amount <= 0 then
    raise exception 'Branch, category, description and positive amount are required';
  end if;
  if pg_catalog.length(v_category)>80 or pg_catalog.length(v_description)>1000 or v_amount>999999999999 then
    raise exception 'Expense fields exceed allowed limits';
  end if;
  if not public.has_branch_access(p_business_id,v_branch_id,'create') then
    raise exception 'Branch create permission required';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_business_id::text || ':' || p_idempotency_key::text,0)
  );

  select e.* into v_existing
  from public.expenses e
  where e.business_id=p_business_id and e.idempotency_key=p_idempotency_key;
  if found then
    if v_existing.branch_id <> v_branch_id
       or v_existing.category <> v_category
       or coalesce(v_existing.description,'') <> v_description
       or v_existing.amount <> v_amount
       or v_existing.expense_date <> v_expense_date then
      raise exception 'Idempotency key was already used for a different expense';
    end if;
    select l.id into v_ledger_id
    from public.cash_ledger_entries l
    where l.business_id=p_business_id and l.idempotency_key=p_idempotency_key;
    return jsonb_build_object(
      'success',true,'expense_id',v_existing.id,'ledger_entry_id',v_ledger_id,
      'amount',v_existing.amount,'replayed',true
    );
  end if;

  insert into public.expenses(
    business_id,branch_id,category,description,amount,expense_date,idempotency_key
  ) values (
    p_business_id,v_branch_id,v_category,v_description,v_amount,v_expense_date,p_idempotency_key
  ) returning id into v_expense_id;

  insert into public.cash_ledger_entries(
    business_id,branch_id,entry_type,direction,amount,payment_method,
    source_table,source_id,idempotency_key,created_by,occurred_at,
    reference,party_label,metadata
  ) values (
    p_business_id,v_branch_id,'expense_payment','out',v_amount,v_payment_method,
    'expenses',v_expense_id,p_idempotency_key,v_user_id,
    v_expense_date::timestamptz,'Expense: '||v_category,v_description,
    jsonb_build_object('expense_id',v_expense_id,'category',v_category)
  ) returning id into v_ledger_id;

  return jsonb_build_object(
    'success',true,'expense_id',v_expense_id,'ledger_entry_id',v_ledger_id,
    'amount',v_amount,'replayed',false
  );
end;
$function$;

revoke all on function public.commit_expense(uuid,uuid,jsonb) from public,anon;
grant execute on function public.commit_expense(uuid,uuid,jsonb) to authenticated;

-- Financial expenses are immutable through the client API. Corrections require a controlled reversal workflow.
drop policy if exists "Branch members can create expenses" on public.expenses;
drop policy if exists "Branch members can delete expenses" on public.expenses;
drop policy if exists "Branch members can edit expenses" on public.expenses;
drop policy if exists "expenses_admin_delete" on public.expenses;
drop policy if exists "expenses_member_insert" on public.expenses;
drop policy if exists "expenses_member_update" on public.expenses;

revoke insert, update, delete on public.expenses from anon, authenticated;
grant select on public.expenses to authenticated;

comment on function public.commit_expense(uuid,uuid,jsonb) is
  'Atomically records an expense and its cash ledger outflow; idempotent and branch-permission checked.';
