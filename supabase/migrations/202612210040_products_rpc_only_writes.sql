-- All product writes must go through audited SECURITY DEFINER RPCs.
revoke insert, update, delete on table public.products from anon, authenticated;
grant select on table public.products to authenticated;
