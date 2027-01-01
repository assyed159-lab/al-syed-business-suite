-- Verify invitation throttles and browser-role isolation on disposable PostgreSQL.
begin;
insert into auth.users(id, raw_user_meta_data, email_confirmed_at)
values ('30000000-0000-4000-8000-000000000001', '{}', now());
set local role service_role;
do $$
declare i integer; v_allowed boolean;
begin
  for i in 1..10 loop
    select public.consume_platform_admin_invitation_slot(
      '30000000-0000-4000-8000-000000000001', 'unique-' || i || '@example.com'
    ) into v_allowed;
    if v_allowed is distinct from true then raise exception 'Admin invitation % unexpectedly blocked', i; end if;
  end loop;
  select public.consume_platform_admin_invitation_slot(
    '30000000-0000-4000-8000-000000000001', 'eleventh@example.com'
  ) into v_allowed;
  if v_allowed is distinct from false then raise exception 'Admin hourly limit did not block invitation 11'; end if;
end $$;
do $$
declare i integer; v_allowed boolean;
begin
  for i in 1..3 loop
    select public.consume_platform_admin_invitation_slot(
      ('30000000-0000-4000-8000-' || lpad((i+1)::text,12,'0'))::uuid,
      'same-target@example.com'
    ) into v_allowed;
    if v_allowed is distinct from true then raise exception 'Target email attempt % unexpectedly blocked', i; end if;
  end loop;
  select public.consume_platform_admin_invitation_slot(
    '30000000-0000-4000-8000-000000000099', 'SAME-TARGET@example.com'
  ) into v_allowed;
  if v_allowed is distinct from false then raise exception 'Normalized email 24-hour limit did not block attempt 4'; end if;
end $$;
reset role;
set local role authenticated;
do $$
begin
  begin
    perform public.consume_platform_admin_invitation_slot(
      '30000000-0000-4000-8000-000000000001','unauthorized@example.com'
    );
    raise exception 'Authenticated role unexpectedly executed invitation guard';
  exception when insufficient_privilege then null; end;
  begin
    perform count(*) from public.platform_admin_invitation_events;
    raise exception 'Authenticated role unexpectedly read invitation audit';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
