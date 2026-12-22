-- Owner-configurable, branch-consolidated daily WhatsApp report delivery.
-- WhatsApp credentials remain Edge Function secrets and are never stored in these tables.

create table if not exists public.whatsapp_daily_report_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  recipient_phone text not null,
  enabled boolean not null default false,
  send_time time without time zone not null default '21:00',
  timezone text not null default 'Asia/Karachi',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whatsapp_daily_report_phone_format
    check (recipient_phone ~ '^\+?[1-9][0-9]{7,14}$'),
  constraint whatsapp_daily_report_timezone
    check (timezone = 'Asia/Karachi')
);

create table if not exists public.whatsapp_daily_report_deliveries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  report_date date not null,
  status text not null default 'processing'
    check (status in ('processing','sent','failed')),
  attempts integer not null default 1 check (attempts between 1 and 3),
  message_id text,
  last_error text,
  next_attempt_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, report_date)
);

alter table public.whatsapp_daily_report_settings enable row level security;
alter table public.whatsapp_daily_report_deliveries enable row level security;

drop policy if exists whatsapp_daily_report_settings_admin_read
  on public.whatsapp_daily_report_settings;
create policy whatsapp_daily_report_settings_admin_read
  on public.whatsapp_daily_report_settings
  for select to authenticated
  using (
    exists (
      select 1 from public.business_members bm
      where bm.business_id = whatsapp_daily_report_settings.business_id
        and bm.user_id = (select auth.uid())
        and bm.role = 'admin'
    )
  );

drop policy if exists whatsapp_daily_report_settings_admin_insert
  on public.whatsapp_daily_report_settings;
create policy whatsapp_daily_report_settings_admin_insert
  on public.whatsapp_daily_report_settings
  for insert to authenticated
  with check (
    exists (
      select 1 from public.business_members bm
      where bm.business_id = whatsapp_daily_report_settings.business_id
        and bm.user_id = (select auth.uid())
        and bm.role = 'admin'
    )
  );

drop policy if exists whatsapp_daily_report_settings_admin_update
  on public.whatsapp_daily_report_settings;
create policy whatsapp_daily_report_settings_admin_update
  on public.whatsapp_daily_report_settings
  for update to authenticated
  using (
    exists (
      select 1 from public.business_members bm
      where bm.business_id = whatsapp_daily_report_settings.business_id
        and bm.user_id = (select auth.uid())
        and bm.role = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.business_members bm
      where bm.business_id = whatsapp_daily_report_settings.business_id
        and bm.user_id = (select auth.uid())
        and bm.role = 'admin'
    )
  );

drop policy if exists whatsapp_daily_report_deliveries_admin_read
  on public.whatsapp_daily_report_deliveries;
create policy whatsapp_daily_report_deliveries_admin_read
  on public.whatsapp_daily_report_deliveries
  for select to authenticated
  using (
    exists (
      select 1 from public.business_members bm
      where bm.business_id = whatsapp_daily_report_deliveries.business_id
        and bm.user_id = (select auth.uid())
        and bm.role = 'admin'
    )
  );

revoke all on public.whatsapp_daily_report_settings from anon, authenticated;
grant select, insert, update on public.whatsapp_daily_report_settings to authenticated;
grant all on public.whatsapp_daily_report_settings to service_role;
revoke all on public.whatsapp_daily_report_deliveries from anon, authenticated;
grant select on public.whatsapp_daily_report_deliveries to authenticated;
grant all on public.whatsapp_daily_report_deliveries to service_role;

create or replace function public.claim_whatsapp_daily_report(
  p_business_id uuid,
  p_report_date date
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  if p_business_id is null or p_report_date is null then
    raise exception 'Business and report date are required';
  end if;

  insert into public.whatsapp_daily_report_deliveries (
    business_id, report_date, status, attempts, updated_at
  )
  values (p_business_id, p_report_date, 'processing', 1, now())
  on conflict (business_id, report_date) do update
    set status = 'processing',
        attempts = public.whatsapp_daily_report_deliveries.attempts + 1,
        last_error = null,
        next_attempt_at = null,
        updated_at = now()
    where public.whatsapp_daily_report_deliveries.status = 'failed'
      and public.whatsapp_daily_report_deliveries.attempts < 3
      and coalesce(public.whatsapp_daily_report_deliveries.next_attempt_at, now()) <= now()
    returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.claim_whatsapp_daily_report(uuid, date) from public, anon, authenticated;
grant execute on function public.claim_whatsapp_daily_report(uuid, date) to service_role;

comment on table public.whatsapp_daily_report_settings is
  'Business-admin-controlled daily WhatsApp report recipient and local send time. Credentials are never stored here.';
comment on table public.whatsapp_daily_report_deliveries is
  'Service-role-only idempotency and delivery audit for automated daily WhatsApp reports.';
