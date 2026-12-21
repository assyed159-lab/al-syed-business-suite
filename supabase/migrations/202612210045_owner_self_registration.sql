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

-- Owner self-registration: provision the first group, business, owner memberships,
-- default branch and business settings atomically with the Supabase Auth user.
-- No service-role key is exposed to the browser.

create or replace function public.provision_new_business_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_group_name text;
  v_business_name text;
  v_group_id uuid;
  v_business_id uuid;
begin
  -- Only the explicit owner-registration flow provisions a workspace.
  if coalesce(new.raw_user_meta_data->>'onboarding_type', '') <> 'business_owner' then
    return new;
  end if;

  v_group_name := left(trim(coalesce(new.raw_user_meta_data->>'group_name', 'Al Syed Group')), 120);
  v_business_name := left(trim(coalesce(new.raw_user_meta_data->>'business_name', '')), 120);

  if length(v_business_name) < 2 then
    raise exception 'Business name must contain at least 2 characters';
  end if;
  if length(v_group_name) < 2 then
    raise exception 'Group name must contain at least 2 characters';
  end if;

  insert into public.business_groups(name)
  values (v_group_name)
  returning id into v_group_id;

  insert into public.businesses(name, group_id)
  values (v_business_name, v_group_id)
  returning id into v_business_id;

  insert into public.business_group_members(group_id, user_id, role)
  values (v_group_id, new.id, 'owner');

  insert into public.business_members(business_id, user_id, role)
  values (v_business_id, new.id, 'admin');

  insert into public.branches(business_id, name, code, is_default, is_active)
  values (v_business_id, 'Main Branch', 'MAIN', true, true);

  insert into public.business_settings(
    business_id, business_name, currency, date_format, invoice_footer, receipt_message
  )
  values (
    v_business_id,
    v_business_name,
    'PKR',
    'DD/MM/YYYY',
    'Thank you for shopping with us.',
    'Thank you for your purchase.'
  );

  insert into public.business_subscriptions(
    business_id, plan_code, status, trial_started_at, trial_ends_at, max_devices
  )
  values (
    v_business_id,
    'trial',
    'trialing',
    now(),
    now() + interval '14 days',
    1
  );

  return new;
end;
$function$;

revoke all on function public.provision_new_business_owner() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_business_owner on auth.users;
create trigger on_auth_user_created_business_owner
after insert on auth.users
for each row
execute function public.provision_new_business_owner();

comment on function public.provision_new_business_owner() is
  'Atomically creates a new owner group, business, admin memberships, default branch and PKR settings for explicit owner self-registration.';
