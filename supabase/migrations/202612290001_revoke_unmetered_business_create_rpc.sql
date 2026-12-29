-- The legacy client-callable SECURITY DEFINER RPC bypasses subscription/trial
-- entitlement checks. Owner registration now provisions first businesses via the
-- verified Auth trigger; no current frontend code calls this legacy RPC.
-- Keep it available only to trusted server-side service_role integrations.
revoke all on function public.create_business(text) from public, anon, authenticated;
grant execute on function public.create_business(text) to service_role;
comment on function public.create_business(text) is
  'Restricted to service_role until a metered, server-authorized business creation RPC replaces this legacy SECURITY DEFINER entry point.';
