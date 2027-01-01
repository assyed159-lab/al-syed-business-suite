-- Verify partial nested grants survive the staff permission migration.
select set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000099',false);
select set_config('request.jwt.claim.role','authenticated',false);

do $partial_nested_permissions$
begin
  if not public.has_branch_module_access(
    '10000000-0000-4000-8000-000000000099',
    '20000000-0000-4000-8000-000000000099',
    'inventory','view','view'
  ) then
    raise exception 'Legacy catalogue view was lost when Inventory nested permissions were partial';
  end if;

  if not public.has_branch_module_access(
    '10000000-0000-4000-8000-000000000099',
    '20000000-0000-4000-8000-000000000099',
    'inventory','adjust_stock','edit'
  ) then
    raise exception 'Existing explicit inventory.adjust_stock grant was not preserved';
  end if;

  if public.has_branch_module_access(
    '10000000-0000-4000-8000-000000000099',
    '20000000-0000-4000-8000-000000000099',
    'inventory','edit','edit'
  ) then
    raise exception 'Legacy edit permission leaked into inventory price editing';
  end if;

  if not public.has_branch_module_access(
    '10000000-0000-4000-8000-000000000099',
    '20000000-0000-4000-8000-000000000099',
    'sales','create','create'
  ) then
    raise exception 'Legacy POS create was lost when Sales nested permissions were partial';
  end if;

  if public.has_branch_module_access(
    '10000000-0000-4000-8000-000000000099',
    '20000000-0000-4000-8000-000000000099',
    'sales','discount','create'
  ) then
    raise exception 'Sales discount was granted by a partial nested permission backfill';
  end if;
end;
$partial_nested_permissions$;

select 'partial nested staff permission migration checks passed' as result;
