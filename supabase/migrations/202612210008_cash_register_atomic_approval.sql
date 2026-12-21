-- Atomic approval/rejection for manual cash requests.
-- Approved requests create exactly one append-only cash-ledger event.
-- Existing historical requests are not backfilled.

create unique index if not exists cash_ledger_cash_request_source_uidx
  on public.cash_ledger_entries (business_id, source_table, source_id, entry_type)
  where source_table = 'cash_register_transactions' and source_id is not null;

drop policy if exists "Admins can review cash movements"
  on public.cash_register_transactions;
drop policy if exists "Branch members can edit cash register transactions"
  on public.cash_register_transactions;
drop policy if exists "Branch members can delete cash register transactions"
  on public.cash_register_transactions;

revoke update, delete on public.cash_register_transactions from anon, authenticated;

create or replace function public.review_cash_register_request(
  p_business_id uuid,
  p_request_id uuid,
  p_status text,
  p_review_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_request public.cash_register_transactions%rowtype;
  v_ledger_id uuid;
  v_note text := nullif(pg_catalog.btrim(coalesce(p_review_note, '')), '');
  v_entry_type text;
  v_direction text;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;
  if p_business_id is null or p_request_id is null
     or p_status not in ('approved', 'rejected') then
    raise exception 'Invalid cash request review';
  end if;
  if pg_catalog.length(coalesce(v_note, '')) > 1000 then
    raise exception 'Review note is too long';
  end if;
  if not public.is_business_admin(p_business_id) then
    raise exception 'Only a business admin can review cash movements';
  end if;

  select c.* into v_request
  from public.cash_register_transactions c
  where c.id = p_request_id and c.business_id = p_business_id
  for update;

  if not found then
    raise exception 'Cash request not found';
  end if;

  if v_request.status <> 'pending' then
    if v_request.status <> p_status then
      raise exception 'Cash request has already been reviewed with a different decision';
    end if;
    select l.id into v_ledger_id
    from public.cash_ledger_entries l
    where l.business_id = p_business_id
      and l.source_table = 'cash_register_transactions'
      and l.source_id = p_request_id;
    return jsonb_build_object(
      'success', true, 'request_id', p_request_id,
      'status', v_request.status, 'ledger_entry_id', v_ledger_id,
      'replayed', true
    );
  end if;

  update public.cash_register_transactions
  set status = p_status,
      reviewed_by = v_user_id,
      reviewed_at = pg_catalog.now(),
      review_note = v_note
  where id = p_request_id and business_id = p_business_id;

  if p_status = 'approved' then
    v_entry_type := case v_request.transaction_type
      when 'cash_in' then 'approved_cash_in'
      when 'cash_out' then 'approved_cash_out'
      else null
    end;
    v_direction := case v_request.transaction_type
      when 'cash_in' then 'in'
      when 'cash_out' then 'out'
      else null
    end;
    if v_entry_type is null or v_direction is null then
      raise exception 'Unsupported cash movement type';
    end if;

    insert into public.cash_ledger_entries (
      business_id, branch_id, entry_type, direction, amount,
      payment_method, source_table, source_id, idempotency_key,
      created_by, occurred_at, reference, party_label, metadata
    ) values (
      p_business_id, v_request.branch_id, v_entry_type, v_direction,
      v_request.amount, 'cash', 'cash_register_transactions',
      p_request_id, gen_random_uuid(), v_user_id, pg_catalog.now(),
      v_request.reason, v_request.created_by::text,
      jsonb_build_object(
        'request_id', p_request_id,
        'reviewed_by', v_user_id,
        'review_note', v_note
      )
    )
    returning id into v_ledger_id;
  end if;

  return jsonb_build_object(
    'success', true, 'request_id', p_request_id,
    'status', p_status, 'ledger_entry_id', v_ledger_id,
    'replayed', false
  );
end;
$function$;

revoke all on function public.review_cash_register_request(uuid, uuid, text, text) from public, anon;
grant execute on function public.review_cash_register_request(uuid, uuid, text, text) to authenticated;
