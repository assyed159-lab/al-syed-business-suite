-- Disposable fixture for cash register requests and ledger workflows.
\i supabase/tests/transactions_postgres_fixture.sql

create table auth.users (id uuid primary key);

alter table public.branches
  add constraint branches_id_business_unique unique (id,business_id);

create table public.test_business_members (
  business_id uuid not null references public.businesses(id),
  user_id uuid not null references auth.users(id),
  primary key (business_id,user_id)
);

create table public.test_business_admins (
  business_id uuid not null references public.businesses(id),
  user_id uuid not null references auth.users(id),
  primary key (business_id,user_id)
);

create or replace function public.is_business_member(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select auth.uid() is not null and exists (
    select 1 from public.test_business_members m
    where m.business_id=p_business_id and m.user_id=auth.uid()
  );
$function$;

create or replace function public.is_business_admin(p_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select auth.uid() is not null and exists (
    select 1 from public.test_business_admins a
    where a.business_id=p_business_id and a.user_id=auth.uid()
  );
$function$;

create table public.cash_register_transactions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id),
  branch_id uuid not null,
  transaction_type text not null check (transaction_type in ('cash_in','cash_out')),
  amount numeric(14,2) not null check (amount>0),
  reason text not null check (length(trim(reason))>0),
  notes text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  review_note text,
  idempotency_key uuid,
  constraint cash_register_review_state_check check (
    (status='pending' and reviewed_by is null and reviewed_at is null)
    or (status in ('approved','rejected') and reviewed_by is not null and reviewed_at is not null)
  ),
  foreign key (branch_id,business_id) references public.branches(id,business_id)
);
