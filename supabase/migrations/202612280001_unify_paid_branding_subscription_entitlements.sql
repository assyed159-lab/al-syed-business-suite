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
create or replace function public.sync_manual_shop_white_label_entitlement()
returns trigger language plpgsql security definer set search_path = ''
as $function$
begin
  update public.business_subscriptions s
  set white_label_enabled=(s.status='active' and s.current_period_ends_at is not null and s.current_period_ends_at>now())
  where s.business_id=new.business_id and exists(select 1 from public.platform_manual_shop_registry r where r.business_id=new.business_id);
  return null;
end;
$function$;
revoke all on function public.sync_manual_shop_white_label_entitlement() from public,anon,authenticated;
grant execute on function public.sync_manual_shop_white_label_entitlement() to service_role;
drop trigger if exists sync_manual_shop_white_label_on_registry_insert on public.platform_manual_shop_registry;
create trigger sync_manual_shop_white_label_on_registry_insert after insert on public.platform_manual_shop_registry for each row execute function public.sync_manual_shop_white_label_entitlement();
drop trigger if exists sync_manual_shop_white_label_on_license_change on public.business_subscriptions;
create trigger sync_manual_shop_white_label_on_license_change after update of status,current_period_ends_at on public.business_subscriptions for each row execute function public.sync_manual_shop_white_label_entitlement();
