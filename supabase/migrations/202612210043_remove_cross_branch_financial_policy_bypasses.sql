-- Remove legacy permissive business-wide policies that bypass branch-scoped financial RLS.
-- Branch-specific policies remain the source of access for staff; business admins retain access via has_branch_access.

drop policy if exists "Members can view cash ledger entries" on public.cash_ledger_entries;
drop policy if exists "Members can view cash register transactions" on public.cash_register_transactions;
drop policy if exists expenses_member_select on public.expenses;

drop policy if exists purchases_member_insert on public.purchases;
drop policy if exists purchases_member_select on public.purchases;
drop policy if exists purchases_member_update on public.purchases;

drop policy if exists sales_member_insert on public.sales;
drop policy if exists sales_member_select on public.sales;
drop policy if exists sales_member_update on public.sales;

drop policy if exists purchase_items_member_insert on public.purchase_items;
drop policy if exists purchase_items_member_select on public.purchase_items;
drop policy if exists purchase_items_member_update on public.purchase_items;

drop policy if exists sale_items_member_insert on public.sale_items;
drop policy if exists sale_items_member_select on public.sale_items;
drop policy if exists sale_items_member_update on public.sale_items;

drop policy if exists "Members can add sale payment ledger entries" on public.sale_payments;
drop policy if exists "Members can view sale payment ledger" on public.sale_payments;
