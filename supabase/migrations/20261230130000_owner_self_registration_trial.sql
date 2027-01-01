-- Owner self-registration and a single 14-day trial per newly created business.
-- This migration is additive; apply only after isolated staging verification.
create table if not exists public.business_subscriptions (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  plan_code text not null default 'trial' check (plan_code in ('trial','basic','pro')),
  status text not null default 'trialing' check (status in ('trialing','active','expired','suspended','cancelled')),
  trial_started_at timestamptz not null default now(),
  trial_ends_at timestamptz not null,
  max_devices integer not null default 1 check (max_devices >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint business_subscriptions_trial_dates_check check (trial_ends_at > trial_started_at)
);
alter table public.business_subscriptions enable row level security;
drop policy if exists "Business members can view subscription" on public.business_subscriptions;
drop policy if exists "Business owners and admins can view subscription" on public.business_subscriptions;
create policy "Business owners and admins can view subscription" on public.business_subscriptions
  for select using (
    exists (
      select 1 from public.business_members bm
      where bm.business_id = business_subscriptions.business_id
        and bm.user_id = (select auth.uid())
        and bm.role in ('admin', 'owner')
    )
    or exists (
      select 1
      from public.businesses b
      join public.business_group_members gm on gm.group_id = b.group_id
      where b.id = business_subscriptions.business_id
        and gm.user_id = (select auth.uid())
        and gm.role = 'owner'
    )
  );
revoke all on public.business_subscriptions from anon;
revoke insert, update, delete on public.business_subscriptions from authenticated;
grant select on public.business_subscriptions to authenticated;

create or replace function public.provision_new_business_owner()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare
  v_group_id uuid;
  v_business_id uuid;
  v_group_name text;
  v_business_name text;
begin
  if coalesce(new.raw_user_meta_data->>'onboarding_type', '') <> 'business_owner' then return new; end if;
  -- Wait for email verification so unconfirmed signups cannot reserve workspaces.
  if new.email_confirmed_at is null then return new; end if;

  -- Serialize concurrent insert/confirmation callbacks for the same Auth user.
  -- The owner-membership check must happen after taking this transaction lock,
  -- otherwise two simultaneous confirmation requests could create two trials.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.id::text, 0)
  );

  if exists (select 1 from public.business_group_members gm where gm.user_id = new.id and gm.role = 'owner') then return new; end if;
  v_group_name := left(trim(coalesce(new.raw_user_meta_data->>'group_name', 'Al Syed Group')), 120);
  v_business_name := left(trim(coalesce(new.raw_user_meta_data->>'business_name', '')), 120);
  if length(v_group_name) < 2 or length(v_business_name) < 2 then
    raise exception 'Valid group and business names are required';
  end if;
  insert into public.business_groups(name) values (v_group_name) returning id into v_group_id;
  insert into public.businesses(name, group_id) values (v_business_name, v_group_id) returning id into v_business_id;
  insert into public.business_group_members(group_id, user_id, role) values (v_group_id, new.id, 'owner');
  insert into public.business_members(business_id, user_id, role) values (v_business_id, new.id, 'admin');
  insert into public.branches(business_id, name, code, is_default, is_active)
    values (v_business_id, 'Main Branch', 'MAIN', true, true);
  insert into public.business_settings(business_id, business_name, currency, date_format, invoice_footer, receipt_message)
    values (v_business_id, v_business_name, 'PKR', 'DD/MM/YYYY', 'Thank you for shopping with us.', 'Thank you for your purchase.');
  insert into public.business_subscriptions(business_id, plan_code, status, trial_started_at, trial_ends_at, max_devices)
    values (v_business_id, 'trial', 'trialing', now(), now() + interval '14 days', 1);
  return new;
end;
$function$;
revoke all on function public.provision_new_business_owner() from public, anon, authenticated;
drop trigger if exists on_auth_user_created_business_owner on auth.users;
create trigger on_auth_user_created_business_owner after insert or update of email_confirmed_at on auth.users
  for each row execute function public.provision_new_business_owner();
comment on function public.provision_new_business_owner() is
  'After email confirmation, atomically provisions a new owner group, first business, memberships, default branch, PKR settings and 14-day trial.';
