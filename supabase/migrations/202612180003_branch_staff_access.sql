-- Al Syed Business Suite: branch staff assignment foundation
-- This migration creates explicit branch assignments and action grants.
-- It does NOT yet replace the operational-table RLS policies; do not treat it
-- as complete branch isolation until the follow-up policy migration is applied.

create table if not exists public.branch_memberships (
  business_id uuid not null references public.businesses(id) on delete cascade,
  branch_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'staff'
    check (role in ('admin', 'manager', 'staff')),
  permissions jsonb not null default '{}'::jsonb
    check (jsonb_typeof(permissions) = 'object'),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (branch_id, user_id),
  constraint branch_memberships_branch_business_fk
    foreign key (branch_id, business_id)
    references public.branches(id, business_id)
    on delete cascade
);

create index if not exists branch_memberships_business_user_idx
  on public.branch_memberships (business_id, user_id);
create index if not exists branch_memberships_user_active_idx
  on public.branch_memberships (user_id, is_active);

alter table public.branch_memberships enable row level security;

drop policy if exists "Users can view their own branch assignments"
  on public.branch_memberships;
create policy "Users can view their own branch assignments"
  on public.branch_memberships
  for select
  using (
    user_id = auth.uid()
    or public.is_business_admin(business_id)
  );

drop policy if exists "Business admins can create branch assignments"
  on public.branch_memberships;
create policy "Business admins can create branch assignments"
  on public.branch_memberships
  for insert
  with check (public.is_business_admin(business_id));

drop policy if exists "Business admins can update branch assignments"
  on public.branch_memberships;
create policy "Business admins can update branch assignments"
  on public.branch_memberships
  for update
  using (public.is_business_admin(business_id))
  with check (public.is_business_admin(business_id));

drop policy if exists "Business admins can delete branch assignments"
  on public.branch_memberships;
create policy "Business admins can delete branch assignments"
  on public.branch_memberships
  for delete
  using (public.is_business_admin(business_id));

create or replace function public.has_branch_access(
  p_business_id uuid,
  p_branch_id uuid,
  p_permission text default null
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_business_admin(p_business_id)
    or exists (
      select 1
      from public.branch_memberships bm
      where bm.business_id = p_business_id
        and bm.branch_id = p_branch_id
        and bm.user_id = auth.uid()
        and bm.is_active = true
        and (
          p_permission is null
          or coalesce((bm.permissions ->> p_permission)::boolean, false)
        )
    );
$$;

comment on table public.branch_memberships is
  'Branch-level staff assignment and permission grants. Operational tables must call has_branch_access in their RLS policies before branch isolation is considered enforced.';
comment on function public.has_branch_access(uuid, uuid, text) is
  'Returns true for business admins or active branch members with the requested explicit permission.';
