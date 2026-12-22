-- Database-backed support tickets.
-- Submitters may create and read only their own business-scoped tickets.
-- Cross-business visibility and updates require immutable Auth app_metadata.

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  requester_name text not null check (char_length(btrim(requester_name)) between 1 and 120),
  requester_contact text not null check (char_length(btrim(requester_contact)) between 3 and 160),
  subject text not null check (char_length(btrim(subject)) between 1 and 160),
  message text not null check (char_length(btrim(message)) between 1 and 5000),
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  admin_reply text check (admin_reply is null or char_length(admin_reply) <= 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists support_tickets_business_created_idx
  on public.support_tickets (business_id, created_at desc);
create index if not exists support_tickets_submitter_created_idx
  on public.support_tickets (created_by, created_at desc);
create index if not exists support_tickets_status_created_idx
  on public.support_tickets (status, created_at desc);

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'platform_admin') = 'true', false);
$$;

revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

alter table public.support_tickets enable row level security;

revoke all on public.support_tickets from public, anon, authenticated;
grant select, insert, update on public.support_tickets to authenticated;

drop policy if exists support_tickets_select_own_or_platform_admin on public.support_tickets;
create policy support_tickets_select_own_or_platform_admin
on public.support_tickets
for select
to authenticated
using (created_by = (select auth.uid()) or (select public.is_platform_admin()));

drop policy if exists support_tickets_insert_business_member on public.support_tickets;
create policy support_tickets_insert_business_member
on public.support_tickets
for insert
to authenticated
with check (
  created_by = (select auth.uid())
  and exists (
    select 1
    from public.business_members bm
    where bm.business_id = support_tickets.business_id
      and bm.user_id = (select auth.uid())
  )
);

drop policy if exists support_tickets_update_platform_admin on public.support_tickets;
create policy support_tickets_update_platform_admin
on public.support_tickets
for update
to authenticated
using ((select public.is_platform_admin()))
with check ((select public.is_platform_admin()));

-- No delete policy or DELETE grant is intentionally provided.
