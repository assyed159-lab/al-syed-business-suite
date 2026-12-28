-- Unify white-label eligibility with the authoritative paid subscription row.
-- The trusted payment-review RPC sets white_label_enabled only after approval.
alter table public.business_subscriptions
  add column if not exists white_label_enabled boolean not null default false;

drop policy if exists "Paid business admins can create business branding"
  on public.business_branding;
create policy "Paid business admins can create business branding"
  on public.business_branding
  for insert to authenticated
  with check (
    public.is_business_admin(business_id)
    and exists (
      select 1
      from public.business_subscriptions s
      where s.business_id = business_branding.business_id
        and s.status = 'active'
        and s.white_label_enabled = true
        and (s.current_period_starts_at is null or s.current_period_starts_at <= now())
        and s.current_period_ends_at > now()
    )
  );

drop policy if exists "Business admins can update paid branding or clear expired logos"
  on public.business_branding;
create policy "Business admins can update paid branding or clear expired logos"
  on public.business_branding
  for update to authenticated
  using (
    public.is_business_admin(business_id)
    and (
      logo_path is not null
      or exists (
        select 1 from public.business_subscriptions s
        where s.business_id = business_branding.business_id
          and s.status = 'active' and s.white_label_enabled = true
          and (s.current_period_starts_at is null or s.current_period_starts_at <= now())
          and s.current_period_ends_at > now()
      )
    )
  )
  with check (
    public.is_business_admin(business_id)
    and (
      logo_path is null
      or exists (
        select 1 from public.business_subscriptions s
        where s.business_id = business_branding.business_id
          and s.status = 'active' and s.white_label_enabled = true
          and (s.current_period_starts_at is null or s.current_period_starts_at <= now())
          and s.current_period_ends_at > now()
      )
    )
  );

-- No duplicate entitlement table: payment approval and expiry live in one source of truth.
drop table if exists public.business_subscription_entitlements;

comment on column public.business_subscriptions.white_label_enabled is
  'Granted only by trusted server-side payment review after a paid subscription is approved.';
