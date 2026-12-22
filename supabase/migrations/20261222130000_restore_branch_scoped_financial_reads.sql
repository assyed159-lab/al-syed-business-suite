-- Restore the permissive half of branch-scoped financial read policies.
-- Migration 202612210043 removed legacy business-wide SELECT policies to prevent
-- cross-branch reads, but the replacement branch policies were restrictive-only.
-- PostgreSQL requires at least one permissive policy for a row to be visible.
-- These policies pair with the existing restrictive branch checks and retain
-- branch isolation through has_branch_access().

create policy "Branch access permits scoped sales reads"
  on public.sales as permissive for select to authenticated
  using (public.has_branch_access(business_id, branch_id, 'view'));

create policy "Branch access permits scoped sale item reads"
  on public.sale_items as permissive for select to authenticated
  using (
    exists (
      select 1
      from public.sales s
      where s.id = sale_items.sale_id
        and s.business_id = sale_items.business_id
        and public.has_branch_access(s.business_id, s.branch_id, 'view')
    )
  );

create policy "Branch access permits scoped expense reads"
  on public.expenses as permissive for select to authenticated
  using (public.has_branch_access(business_id, branch_id, 'view'));

create policy "Branch access permits scoped purchase reads"
  on public.purchases as permissive for select to authenticated
  using (public.has_branch_access(business_id, branch_id, 'view'));

create policy "Branch access permits scoped purchase item reads"
  on public.purchase_items as permissive for select to authenticated
  using (
    exists (
      select 1
      from public.purchases p
      where p.id = purchase_items.purchase_id
        and p.business_id = purchase_items.business_id
        and public.has_branch_access(p.business_id, p.branch_id, 'view')
    )
  );

create policy "Branch access permits scoped cash ledger reads"
  on public.cash_ledger_entries as permissive for select to authenticated
  using (public.has_branch_access(business_id, branch_id, 'view'));

create policy "Branch access permits scoped cash register reads"
  on public.cash_register_transactions as permissive for select to authenticated
  using (public.has_branch_access(business_id, branch_id, 'view'));

create policy "Branch access permits scoped sale payment reads"
  on public.sale_payments as permissive for select to authenticated
  using (
    exists (
      select 1
      from public.sales s
      where s.id = sale_payments.sale_id
        and s.business_id = sale_payments.business_id
        and public.has_branch_access(s.business_id, s.branch_id, 'view')
    )
  );
