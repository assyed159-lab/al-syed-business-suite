-- Al Syed Business Suite: idempotency registry for atomic POS and purchase RPCs.
-- This migration is an infrastructure prerequisite only. It does not create or
-- enable checkout/purchase RPCs and does not alter existing operational rows.
--
-- RPC implementation must claim a row, perform the complete transaction, store
-- the result, and commit in the same PostgreSQL transaction. A failed RPC then
-- rolls back both the registry row and all operational writes.

create table if not exists public.business_transaction_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null
    references public.businesses(id) on delete cascade,
  operation text not null
    check (operation in ('pos_sale', 'purchase')),
  idempotency_key uuid not null,
  request_payload jsonb not null
    check (jsonb_typeof(request_payload) = 'object'),
  result jsonb,
  created_by uuid not null default auth.uid()
    references auth.users(id),
  created_at timestamptz not null default now(),
  completed_at timestamptz,

  constraint business_transaction_requests_idempotency_unique
    unique (business_id, operation, idempotency_key),

  constraint business_transaction_requests_completion_check
    check (
      (result is null and completed_at is null)
      or
      (result is not null and completed_at is not null)
    )
);

create index if not exists business_transaction_requests_business_created_idx
  on public.business_transaction_requests (business_id, created_at desc);

alter table public.business_transaction_requests
  enable row level security;

-- No direct browser access. Only vetted SECURITY DEFINER transaction RPCs
-- owned by the database migration owner may read/write this internal registry.
revoke all privileges on table public.business_transaction_requests
  from public, anon, authenticated;

comment on table public.business_transaction_requests is
  'Internal idempotency registry for atomic POS sale and purchase RPCs. Claim, operational writes, and result persistence must occur in one database transaction. Browser roles have no direct table privileges.';
