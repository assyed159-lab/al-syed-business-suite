begin;
set local role authenticated;
set local request.jwt.claim.sub = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

do $$
begin
  if (select count(*) from public.sales) <> 1 then raise exception 'sales branch read failed'; end if;
  if (select count(*) from public.sale_items) <> 1 then raise exception 'sale item parent branch read failed'; end if;
  if (select count(*) from public.expenses) <> 1 then raise exception 'expense branch read failed'; end if;
  if (select count(*) from public.purchases) <> 1 then raise exception 'purchase branch read failed'; end if;
  if (select count(*) from public.purchase_items) <> 1 then raise exception 'purchase item parent branch read failed'; end if;
  if (select count(*) from public.cash_ledger_entries) <> 1 then raise exception 'cash ledger branch read failed'; end if;
  if (select count(*) from public.cash_register_transactions) <> 1 then raise exception 'cash register branch read failed'; end if;
  if (select count(*) from public.sale_payments) <> 1 then raise exception 'sale payment parent branch read failed'; end if;
end $$;
rollback;
