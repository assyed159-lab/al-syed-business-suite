-- Allow branch-authorized users to read allocation details for purchase reconciliation.
-- RLS policies still enforce branch view access. Clients cannot mutate allocation rows.
grant select on table public.supplier_payment_allocations to authenticated;
revoke insert, update, delete on table public.supplier_payment_allocations from anon, authenticated;
