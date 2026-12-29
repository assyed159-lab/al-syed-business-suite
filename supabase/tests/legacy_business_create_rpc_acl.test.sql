-- Verify the legacy unmetered business-creation RPC is not client-executable.
begin;
do $$
begin
  if has_function_privilege('anon','public.create_business(text)','EXECUTE') then
    raise exception 'anon unexpectedly retains EXECUTE on legacy business creation';
  end if;
  if has_function_privilege('authenticated','public.create_business(text)','EXECUTE') then
    raise exception 'authenticated unexpectedly retains EXECUTE on legacy business creation';
  end if;
  if has_function_privilege('service_role','public.create_business(text)','EXECUTE') is not true then
    raise exception 'service_role must retain server-side EXECUTE';
  end if;
end $$;
set local role authenticated;
do $$
begin
  begin
    perform public.create_business('Should Never Exist');
    raise exception 'authenticated unexpectedly executed legacy business creation';
  exception when insufficient_privilege then
    null;
  end;
end $$;
reset role;
do $$
begin
  if exists(select 1 from public.businesses where name='Should Never Exist') then
    raise exception 'Unauthorized RPC call created business data';
  end if;
end $$;
rollback;
