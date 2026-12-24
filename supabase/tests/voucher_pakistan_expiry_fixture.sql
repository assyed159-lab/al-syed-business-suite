-- Minimal disposable fixture for the Pakistan business-date migration.
create table public.vouchers (expires_on date);

create function public.commit_pos_sale(
  p_business_id uuid,
  p_idempotency_key uuid,
  p_payload jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_voucher public.vouchers%rowtype;
begin
  if v_voucher.expires_on is not null and v_voucher.expires_on < current_date then
    raise exception 'Voucher has expired';
  end if;
  return jsonb_build_object('success', true);
end;
$function$;
