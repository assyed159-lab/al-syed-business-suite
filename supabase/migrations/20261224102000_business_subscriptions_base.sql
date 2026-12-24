-- One 14-day trial is created for every newly registered business.
create table if not exists public.business_subscriptions (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  plan_code text not null default 'trial' check (plan_code in ('trial','basic','pro')),
  status text not null default 'trialing'
    check (status in ('trialing','active','expired','suspended','cancelled')),
  trial_started_at timestamptz not null default now(),
  trial_ends_at timestamptz not null,
  max_devices integer not null default 1 check (max_devices >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_subscriptions_trial_dates_check check (trial_ends_at > trial_started_at)
);

alter table public.business_subscriptions enable row level security;
drop policy if exists "Business members can view subscription" on public.business_subscriptions;
create policy "Business members can view subscription"
  on public.business_subscriptions for select
  using (public.is_business_member(business_id));

revoke all on public.business_subscriptions from anon;
revoke insert, update, delete on public.business_subscriptions from authenticated;
grant select on public.business_subscriptions to authenticated;

-- Deliberately no Auth signup trigger: initial onboarding is Super Admin-only.
-- Existing businesses without a subscription row remain grandfathered.
