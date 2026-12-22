-- Defense-in-depth follow-up: revoke the default PUBLIC/anon EXECUTE grant
-- from the stock transfer SECURITY DEFINER RPC.
revoke all on function public.commit_stock_transfer(uuid, uuid, uuid, uuid, numeric, text, uuid)
  from public, anon;
grant execute on function public.commit_stock_transfer(uuid, uuid, uuid, uuid, numeric, text, uuid)
  to authenticated;
