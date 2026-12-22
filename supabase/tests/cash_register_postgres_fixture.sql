-- Disposable fixture for cash register requests and ledger workflows.
\i supabase/tests/transactions_postgres_fixture.sql

create table public.test_business_members (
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

-- Model module-level cash request grants so the final migration order is tested.
ALTER TABLE public.test_branch_permissions
  ADD COLUMN can_cash_in boolean NOT NULL DEFAULT false,
  ADD COLUMN can_cash_out boolean NOT NULL DEFAULT false,
  ADD COLUMN can_close_day boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.has_branch_access(p_business_id uuid, p_branch_id uuid, p_action text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.test_branch_permissions p
      WHERE p.business_id=p_business_id
        AND p.branch_id=p_branch_id
        AND p.user_id=auth.uid()
        AND CASE p_action
          WHEN 'create' THEN p.can_create
          WHEN 'cash_register.request_cash_in' THEN p.can_cash_in
          WHEN 'cash_register.request_cash_out' THEN p.can_cash_out
          WHEN 'cash_register.close_day' THEN p.can_close_day
          ELSE true
        END
    );
$function$;
