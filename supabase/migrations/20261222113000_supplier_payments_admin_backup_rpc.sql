-- Export the legacy unallocated supplier payment rows through a narrowly scoped RPC.
-- Direct table SELECT remains revoked by transaction hardening; this function is
-- available only to authenticated business admins and is paginated by the client.

create or replace function public.export_legacy_supplier_payments_for_backup(
  p_business_id uuid,
  p_limit integer default 500,
  p_offset integer default 0
)
returns setof public.supplier_payments
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;
  if p_business_id is null or not public.is_business_admin(p_business_id) then
    raise exception 'Only a business admin can export legacy supplier payments';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'Backup page size must be between 1 and 500';
  end if;
  if p_offset is null or p_offset < 0 or p_offset > 50000 then
    raise exception 'Backup page offset must be between zero and 50,000';
  end if;

  return query
    select sp.*
    from public.supplier_payments sp
    where sp.business_id = p_business_id
    order by sp.id asc
    limit p_limit
    offset p_offset;
end;
$function$;

revoke all on function public.export_legacy_supplier_payments_for_backup(uuid,integer,integer)
  from public, anon, authenticated;
grant execute on function public.export_legacy_supplier_payments_for_backup(uuid,integer,integer)
  to authenticated;

comment on function public.export_legacy_supplier_payments_for_backup(uuid,integer,integer) is
  'Returns one business-scoped page of legacy supplier payment rows to authenticated business admins for backup export. Direct table SELECT is not granted.';
