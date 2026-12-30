
-- Atomic invitation throttling and minimal audit trail for the trusted platform-admin endpoint.
-- Candidate migration only: validate against the exact production schema before release.
create table if not exists public.platform_admin_invitation_events (
  id bigint generated always as identity primary key,
  admin_user_id uuid not null,
  target_email_hash text not null check (length(target_email_hash) = 32),
  created_at timestamptz not null default now()
);
create index if not exists platform_admin_invitation_events_admin_created_idx
  on public.platform_admin_invitation_events (admin_user_id, created_at desc);
create index if not exists platform_admin_invitation_events_email_created_idx
  on public.platform_admin_invitation_events (target_email_hash, created_at desc);

alter table public.platform_admin_invitation_events enable row level security;
revoke all on public.platform_admin_invitation_events from public, anon, authenticated;
grant all on public.platform_admin_invitation_events to service_role;

create or replace function public.consume_platform_admin_invitation_slot(
  p_admin_user_id uuid, p_target_email text
)
returns boolean language plpgsql security definer set search_path = ''
as $function$
declare
  v_email_hash text;
  v_admin_lock bigint;
  v_email_lock bigint;
  v_count bigint;
begin
  if p_admin_user_id is null or p_target_email is null
     or length(trim(p_target_email)) < 3 or length(trim(p_target_email)) > 254 then
    return false;
  end if;
  v_email_hash := pg_catalog.md5(pg_catalog.lower(pg_catalog.btrim(p_target_email)));
  v_admin_lock := pg_catalog.hashtextextended('owner-invite-admin:' || p_admin_user_id::text, 0);
  v_email_lock := pg_catalog.hashtextextended('owner-invite-email:' || v_email_hash, 0);
  if v_admin_lock <= v_email_lock then
    perform pg_catalog.pg_advisory_xact_lock(v_admin_lock);
    perform pg_catalog.pg_advisory_xact_lock(v_email_lock);
  else
    perform pg_catalog.pg_advisory_xact_lock(v_email_lock);
    perform pg_catalog.pg_advisory_xact_lock(v_admin_lock);
  end if;
  select count(*) into v_count from public.platform_admin_invitation_events e
  where e.admin_user_id = p_admin_user_id and e.created_at > pg_catalog.now() - interval '1 hour';
  if v_count >= 10 then return false; end if;
  select count(*) into v_count from public.platform_admin_invitation_events e
  where e.target_email_hash = v_email_hash and e.created_at > pg_catalog.now() - interval '24 hours';
  if v_count >= 3 then return false; end if;
  insert into public.platform_admin_invitation_events(admin_user_id, target_email_hash)
  values (p_admin_user_id, v_email_hash);
  return true;
end;
$function$;
revoke all on function public.consume_platform_admin_invitation_slot(uuid, text) from public, anon, authenticated;
grant execute on function public.consume_platform_admin_invitation_slot(uuid, text) to service_role;
comment on table public.platform_admin_invitation_events is
  'Minimal invitation attempt audit: admin UUID, one-way normalized email hash and timestamp; inaccessible to browser roles.';
comment on function public.consume_platform_admin_invitation_slot(uuid, text) is
  'Atomically allows at most 10 invitations per platform admin per hour and 3 attempts per normalized target email per 24 hours; callable only by service_role.';
