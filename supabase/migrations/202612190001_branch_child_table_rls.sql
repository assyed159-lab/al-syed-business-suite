-- Al Syed Business Suite: branch isolation for operational child rows.
-- Apply only after 202612180002_branch_foundation.sql,
-- 202612180003_branch_staff_access.sql, and
-- 202612180004_branch_operational_rls.sql.
--
-- Child rows inherit branch scope from their parent sale/purchase.
-- supplier_payments is intentionally excluded: the verified live schema has no
-- purchase_id or branch_id on that table, so branch ownership cannot be safely
-- inferred without a separate data-model migration.

-- SALE ITEMS ---------------------------------------------------------------
drop policy if exists "Branch members can view sale items" on public.sale_items;
create policy "Branch members can view sale items"
  on public.sale_items as restrictive for select
  using (
    exists (
      select 1
      from public.sales s
      where s.id = sale_items.sale_id
        and s.business_id = sale_items.business_id
        and public.has_branch_access(s.business_id, s.branch_id, 'view')
    )
  );

drop policy if exists "Branch members can create sale items" on public.sale_items;
create policy "Branch members can create sale items"
  on public.sale_items as restrictive for insert
  with check (
    exists (
      select 1
      from public.sales s
      where s.id = sale_items.sale_id
        and s.business_id = sale_items.business_id
        and public.has_branch_access(s.business_id, s.branch_id, 'create')
    )
  );

drop policy if exists "Branch members can edit sale items" on public.sale_items;
create policy "Branch members can edit sale items"
  on public.sale_items as restrictive for update
  using (
    exists (
      select 1
      from public.sales s
      where s.id = sale_items.sale_id
        and s.business_id = sale_items.business_id
        and public.has_branch_access(s.business_id, s.branch_id, 'edit')
    )
  )
  with check (
    exists (
      select 1
      from public.sales s
      where s.id = sale_items.sale_id
        and s.business_id = sale_items.business_id
        and public.has_branch_access(s.business_id, s.branch_id, 'edit')
    )
  );

drop policy if exists "Branch members can delete sale items" on public.sale_items;
create policy "Branch members can delete sale items"
  on public.sale_items as restrictive for delete
  using (
    exists (
      select 1
      from public.sales s
      where s.id = sale_items.sale_id
        and s.business_id = sale_items.business_id
        and public.has_branch_access(s.business_id, s.branch_id, 'delete')
    )
  );

-- PURCHASE ITEMS -----------------------------------------------------------
drop policy if exists "Branch members can view purchase items" on public.purchase_items;
create policy "Branch members can view purchase items"
  on public.purchase_items as restrictive for select
  using (
    exists (
      select 1
      from public.purchases p
      where p.id = purchase_items.purchase_id
        and p.business_id = purchase_items.business_id
        and public.has_branch_access(p.business_id, p.branch_id, 'view')
    )
  );

drop policy if exists "Branch members can create purchase items" on public.purchase_items;
create policy "Branch members can create purchase items"
  on public.purchase_items as restrictive for insert
  with check (
    exists (
      select 1
      from public.purchases p
      where p.id = purchase_items.purchase_id
        and p.business_id = purchase_items.business_id
        and public.has_branch_access(p.business_id, p.branch_id, 'create')
    )
  );

drop policy if exists "Branch members can edit purchase items" on public.purchase_items;
create policy "Branch members can edit purchase items"
  on public.purchase_items as restrictive for update
  using (
    exists (
      select 1
      from public.purchases p
      where p.id = purchase_items.purchase_id
        and p.business_id = purchase_items.business_id
        and public.has_branch_access(p.business_id, p.branch_id, 'edit')
    )
  )
  with check (
    exists (
      select 1
      from public.purchases p
      where p.id = purchase_items.purchase_id
        and p.business_id = purchase_items.business_id
        and public.has_branch_access(p.business_id, p.branch_id, 'edit')
    )
  );

drop policy if exists "Branch members can delete purchase items" on public.purchase_items;
create policy "Branch members can delete purchase items"
  on public.purchase_items as restrictive for delete
  using (
    exists (
      select 1
      from public.purchases p
      where p.id = purchase_items.purchase_id
        and p.business_id = purchase_items.business_id
        and public.has_branch_access(p.business_id, p.branch_id, 'delete')
    )
  );

comment on table public.sale_items is
  'Child rows inherit branch access from their parent sales row via restrictive RLS.';
comment on table public.purchase_items is
  'Child rows inherit branch access from their parent purchases row via restrictive RLS.';
