drop policy if exists "Members can request cash movements" on public.cash_register_transactions;
drop policy if exists "Branch members can create cash register transactions" on public.cash_register_transactions;
revoke insert on public.cash_register_transactions from anon, public, authenticated;

create or replace function public.create_cash_register_request(
  p_business_id uuid,
  p_branch_id uuid,
  p_transaction_type text,
  p_amount numeric,
  p_reason text,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $function$
declare
  v_user_id uuid:=auth.uid();
  v_id uuid;
  v_reason text:=pg_catalog.btrim(coalesce(p_reason,''));
  v_notes text:=nullif(pg_catalog.btrim(coalesce(p_notes,'')),'');
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_business_id is null or p_branch_id is null then
    raise exception 'Business aur branch required hain';
  end if;
  if p_transaction_type not in ('cash_in','cash_out') then
    raise exception 'Invalid cash movement type';
  end if;
  if p_amount is null or p_amount<=0 or p_amount>999999999999
     or p_amount<>round(p_amount,2) then
    raise exception 'Invalid cash amount';
  end if;
  if pg_catalog.length(v_reason) not between 1 and 200 then
    raise exception 'Reason 1 se 200 characters ka hona chahiye';
  end if;
  if pg_catalog.length(coalesce(v_notes,''))>1000 then
    raise exception 'Notes 1000 characters se zyada nahi ho sakte';
  end if;
  if not public.has_branch_access(p_business_id,p_branch_id,'create') then
    raise exception 'Branch create permission required';
  end if;

  insert into public.cash_register_transactions(
    business_id,branch_id,transaction_type,amount,reason,notes,status,created_by
  ) values (
    p_business_id,p_branch_id,p_transaction_type,p_amount,v_reason,v_notes,'pending',v_user_id
  ) returning id into v_id;

  return jsonb_build_object('success',true,'request_id',v_id,'status','pending');
end;
$function$;

revoke all on function public.create_cash_register_request(uuid,uuid,text,numeric,text,text) from public,anon;
grant execute on function public.create_cash_register_request(uuid,uuid,text,numeric,text,text) to authenticated;
