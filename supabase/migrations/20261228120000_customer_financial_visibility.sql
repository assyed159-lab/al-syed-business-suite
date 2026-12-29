begin;

-- Customer store-credit balances and ledger history are financial data. A generic
-- branch view grant is not enough; require customers.view_financials.
drop policy if exists customer_store_credits_branch_select on public.customer_store_credits;
drop policy if exists customer_store_credit_transactions_branch_select on public.customer_store_credit_transactions;

create policy customer_store_credits_financial_view
  on public.customer_store_credits for select to authenticated
  using (
    public.is_business_admin(business_id)
    or public.has_branch_module_access(business_id, branch_id, 'customers', 'view_financials', null)
  );

create policy customer_store_credit_transactions_financial_view
  on public.customer_store_credit_transactions for select to authenticated
  using (
    public.is_business_admin(business_id)
    or public.has_branch_module_access(business_id, branch_id, 'customers', 'view_financials', null)
  );

-- Extend the existing Customer permission object without changing the two
-- independently enforced issue/redeem actions from the prerequisite migration.
do $customer_financial_visibility$
declare
  v_definition text;
  v_old text;
  v_new text;
  v_count integer;
begin
  select pg_catalog.pg_get_functiondef(
    'public.assign_branch_staff_membership(uuid,uuid,uuid,text,jsonb)'::regprocedure
  ) into v_definition;

  v_old := 'e.key not in (''issue_store_credit'',''redeem_store_credit'')';
  v_new := 'e.key not in (''view_financials'',''issue_store_credit'',''redeem_store_credit'')';
  v_count := (
    pg_catalog.length(v_definition)
    - pg_catalog.length(pg_catalog.replace(v_definition, v_old, ''))
  ) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected one customer permission allow-list; found %', v_count;
  end if;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  v_old := '''issue_store_credit'',coalesce((p_permissions#>>''{customers,issue_store_credit}'')::boolean,false),';
  v_new := '''view_financials'',coalesce((p_permissions#>>''{customers,view_financials}'')::boolean,false),' || E'
   ' || v_old;
  v_count := (
    pg_catalog.length(v_definition)
    - pg_catalog.length(pg_catalog.replace(v_definition, v_old, ''))
  ) / pg_catalog.length(v_old);
  if v_count <> 1 then
    raise exception 'Expected one customer issue permission persistence field; found %', v_count;
  end if;

  execute pg_catalog.replace(v_definition, v_old, v_new);
end;
$customer_financial_visibility$;


-- Customer loyalty points are financial data; idempotency keys are internal.
-- RLS still scopes rows, while column grants prevent authenticated clients from
-- selecting either sensitive field directly. Keep the profile columns available.
revoke select on table public.customers from public, anon, authenticated;
revoke select (loyalty_points, idempotency_key) on table public.customers from authenticated;
grant select (
  id, business_id, branch_id, name, phone, address, membership, notes, created_at
) on table public.customers to authenticated;

commit;