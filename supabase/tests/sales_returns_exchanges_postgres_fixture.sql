-- Disposable fixture for atomic sales returns, refunds and exchanges.
-- Reuses the synthetic POS/purchase fixture; never run against production.
\i supabase/tests/transactions_postgres_fixture.sql

create table auth.users (
  id uuid primary key
);

alter table public.branches
  add constraint branches_id_business_unique unique (id,business_id);
alter table public.customers
  add constraint customers_business_id_unique unique (business_id,id);
alter table public.products
  add constraint products_business_id_unique unique (business_id,id);
alter table public.sales
  add constraint sales_business_id_unique unique (business_id,id);

alter table public.customers
  add column loyalty_points integer not null default 0;
alter table public.sales
  add column loyalty_points_earned integer not null default 0;

-- Sales return/exchange migrations reference a real authenticated user.
insert into auth.users(id)
values ('40000000-0000-4000-8000-000000000001');

-- Match production helper behavior: branch must belong to the requested business,
-- remain active, and have an authenticated branch permission.
create or replace function public.has_branch_access(p_business_id uuid,p_branch_id uuid,p_action text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select auth.uid() is not null
    and exists (
      select 1
      from public.branches b
      join public.test_branch_permissions p
        on p.business_id=b.business_id and p.branch_id=b.id
      where b.id=p_branch_id
        and b.business_id=p_business_id
        and b.is_active=true
        and p.user_id=auth.uid()
        and (p_action<>'create' or p.can_create)
    );
$function$;
