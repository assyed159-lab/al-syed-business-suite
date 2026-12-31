begin;

-- Convert legacy branch-level grants into explicit module grants before
-- removing ambiguous fallback for Inventory and Sales. Preserve catalogue
-- visibility and ordinary POS sale creation; keep price edits and discounts
-- denied unless the owner explicitly grants the nested permission.
update public.branch_memberships bm
set permissions = coalesce(bm.permissions, '{}'::jsonb) || jsonb_build_object(
  'inventory', jsonb_build_object(
    'view', coalesce(bm.permissions ->> 'view', 'false') = 'true',
    'create', false,
    'edit', false,
    'delete', false,
    'adjust_stock', false
  )
)
where jsonb_typeof(coalesce(bm.permissions, '{}'::jsonb) -> 'inventory') is distinct from 'object';

update public.branch_memberships bm
set permissions = coalesce(bm.permissions, '{}'::jsonb) || jsonb_build_object(
  'sales', jsonb_build_object(
    'create', coalesce(bm.permissions ->> 'create', 'false') = 'true',
    'discount', false,
    'create_return', false,
    'confirm_refund_payout', false,
    'create_exchange', false
  )
)
where jsonb_typeof(coalesce(bm.permissions, '{}'::jsonb) -> 'sales') is distinct from 'object';

-- Inventory and Sales require explicit nested module grants. A legacy root
-- "edit" or "create" flag must never imply inventory price editing or POS
-- discount authority. Business admins retain their existing bypass.
create or replace function public.has_branch_module_access(
  p_business_id uuid,
  p_branch_id uuid,
  p_module text,
  p_action text,
  p_legacy_action text default null
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select public.is_business_admin(p_business_id)
    or exists (
      select 1
      from public.branches b
      join public.branch_memberships bm
        on bm.branch_id = b.id
       and bm.business_id = b.business_id
      where b.id = p_branch_id
        and b.business_id = p_business_id
        and b.is_active = true
        and bm.user_id = (select auth.uid())
        and bm.is_active = true
        and case
          when p_module in ('inventory','sales','purchases','expenses','supplier_payments','customer_payments','cash_register','reports','customers')
            then jsonb_typeof(bm.permissions -> p_module) = 'object'
              and coalesce(bm.permissions #>> array[p_module,p_action], 'false') = 'true'
          when jsonb_typeof(bm.permissions -> p_module) = 'object'
            then coalesce(bm.permissions #>> array[p_module,p_action], 'false') = 'true'
          else coalesce(
            bm.permissions ->> coalesce(p_legacy_action, p_action),
            'false'
          ) = 'true'
        end
    );
$function$;

revoke all on function public.has_branch_module_access(uuid,uuid,text,text,text) from public,anon;
grant execute on function public.has_branch_module_access(uuid,uuid,text,text,text) to authenticated;

commit;
