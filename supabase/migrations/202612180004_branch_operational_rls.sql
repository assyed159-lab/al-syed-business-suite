-- Al Syed Business Suite: enforce branch permissions on operational records.
-- Apply only after branch foundation (002) and branch staff assignments (003).
-- Staff must be assigned to each branch and granted explicit permission keys.
-- Business admins retain access through has_branch_access().


drop policy if exists "Branch members can view products" on public.products;
create policy "Branch members can view products"
  on public.products as restrictive for select
  using (public.has_branch_access(business_id, branch_id, 'view'));

drop policy if exists "Branch members can create products" on public.products;
create policy "Branch members can create products"
  on public.products as restrictive for insert
  with check (public.has_branch_access(business_id, branch_id, 'create'));

drop policy if exists "Branch members can edit products" on public.products;
create policy "Branch members can edit products"
  on public.products as restrictive for update
  using (public.has_branch_access(business_id, branch_id, 'edit'))
  with check (public.has_branch_access(business_id, branch_id, 'edit'));

drop policy if exists "Branch members can delete products" on public.products;
create policy "Branch members can delete products"
  on public.products as restrictive for delete
  using (public.has_branch_access(business_id, branch_id, 'delete'));


drop policy if exists "Branch members can view sales" on public.sales;
create policy "Branch members can view sales"
  on public.sales as restrictive for select
  using (public.has_branch_access(business_id, branch_id, 'view'));

drop policy if exists "Branch members can create sales" on public.sales;
create policy "Branch members can create sales"
  on public.sales as restrictive for insert
  with check (public.has_branch_access(business_id, branch_id, 'create'));

drop policy if exists "Branch members can edit sales" on public.sales;
create policy "Branch members can edit sales"
  on public.sales as restrictive for update
  using (public.has_branch_access(business_id, branch_id, 'edit'))
  with check (public.has_branch_access(business_id, branch_id, 'edit'));

drop policy if exists "Branch members can delete sales" on public.sales;
create policy "Branch members can delete sales"
  on public.sales as restrictive for delete
  using (public.has_branch_access(business_id, branch_id, 'delete'));


drop policy if exists "Branch members can view purchases" on public.purchases;
create policy "Branch members can view purchases"
  on public.purchases as restrictive for select
  using (public.has_branch_access(business_id, branch_id, 'view'));

drop policy if exists "Branch members can create purchases" on public.purchases;
create policy "Branch members can create purchases"
  on public.purchases as restrictive for insert
  with check (public.has_branch_access(business_id, branch_id, 'create'));

drop policy if exists "Branch members can edit purchases" on public.purchases;
create policy "Branch members can edit purchases"
  on public.purchases as restrictive for update
  using (public.has_branch_access(business_id, branch_id, 'edit'))
  with check (public.has_branch_access(business_id, branch_id, 'edit'));

drop policy if exists "Branch members can delete purchases" on public.purchases;
create policy "Branch members can delete purchases"
  on public.purchases as restrictive for delete
  using (public.has_branch_access(business_id, branch_id, 'delete'));


drop policy if exists "Branch members can view customers" on public.customers;
create policy "Branch members can view customers"
  on public.customers as restrictive for select
  using (public.has_branch_access(business_id, branch_id, 'view'));

drop policy if exists "Branch members can create customers" on public.customers;
create policy "Branch members can create customers"
  on public.customers as restrictive for insert
  with check (public.has_branch_access(business_id, branch_id, 'create'));

drop policy if exists "Branch members can edit customers" on public.customers;
create policy "Branch members can edit customers"
  on public.customers as restrictive for update
  using (public.has_branch_access(business_id, branch_id, 'edit'))
  with check (public.has_branch_access(business_id, branch_id, 'edit'));

drop policy if exists "Branch members can delete customers" on public.customers;
create policy "Branch members can delete customers"
  on public.customers as restrictive for delete
  using (public.has_branch_access(business_id, branch_id, 'delete'));


drop policy if exists "Branch members can view expenses" on public.expenses;
create policy "Branch members can view expenses"
  on public.expenses as restrictive for select
  using (public.has_branch_access(business_id, branch_id, 'view'));

drop policy if exists "Branch members can create expenses" on public.expenses;
create policy "Branch members can create expenses"
  on public.expenses as restrictive for insert
  with check (public.has_branch_access(business_id, branch_id, 'create'));

drop policy if exists "Branch members can edit expenses" on public.expenses;
create policy "Branch members can edit expenses"
  on public.expenses as restrictive for update
  using (public.has_branch_access(business_id, branch_id, 'edit'))
  with check (public.has_branch_access(business_id, branch_id, 'edit'));

drop policy if exists "Branch members can delete expenses" on public.expenses;
create policy "Branch members can delete expenses"
  on public.expenses as restrictive for delete
  using (public.has_branch_access(business_id, branch_id, 'delete'));


drop policy if exists "Branch members can view suppliers" on public.suppliers;
create policy "Branch members can view suppliers"
  on public.suppliers as restrictive for select
  using (public.has_branch_access(business_id, branch_id, 'view'));

drop policy if exists "Branch members can create suppliers" on public.suppliers;
create policy "Branch members can create suppliers"
  on public.suppliers as restrictive for insert
  with check (public.has_branch_access(business_id, branch_id, 'create'));

drop policy if exists "Branch members can edit suppliers" on public.suppliers;
create policy "Branch members can edit suppliers"
  on public.suppliers as restrictive for update
  using (public.has_branch_access(business_id, branch_id, 'edit'))
  with check (public.has_branch_access(business_id, branch_id, 'edit'));

drop policy if exists "Branch members can delete suppliers" on public.suppliers;
create policy "Branch members can delete suppliers"
  on public.suppliers as restrictive for delete
  using (public.has_branch_access(business_id, branch_id, 'delete'));


drop policy if exists "Branch members can view cash register transactions" on public.cash_register_transactions;
create policy "Branch members can view cash register transactions"
  on public.cash_register_transactions as restrictive for select
  using (public.has_branch_access(business_id, branch_id, 'view'));

drop policy if exists "Branch members can create cash register transactions" on public.cash_register_transactions;
create policy "Branch members can create cash register transactions"
  on public.cash_register_transactions as restrictive for insert
  with check (public.has_branch_access(business_id, branch_id, 'create'));

drop policy if exists "Branch members can edit cash register transactions" on public.cash_register_transactions;
create policy "Branch members can edit cash register transactions"
  on public.cash_register_transactions as restrictive for update
  using (public.has_branch_access(business_id, branch_id, 'edit'))
  with check (public.has_branch_access(business_id, branch_id, 'edit'));

drop policy if exists "Branch members can delete cash register transactions" on public.cash_register_transactions;
create policy "Branch members can delete cash register transactions"
  on public.cash_register_transactions as restrictive for delete
  using (public.has_branch_access(business_id, branch_id, 'delete'));


comment on schema public is
  'Al Syed Business Suite branch access policies use explicit view/create/edit/delete permission keys on branch_memberships.';
