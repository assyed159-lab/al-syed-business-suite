-- Al Syed Business Suite: paid white-label shop branding foundation
-- This migration is intentionally staged for review. Do NOT apply to production
-- until the subscription activation workflow and storage policies are reviewed.
--
-- Entitlements are written only by trusted server-side billing/admin code using
-- the Supabase service role. Browser clients may read their own business row only.
create table if not exists public.business_subscription_entitlements (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  plan_code text not null,
  status text not null check (status in ('active', 'trial', 'past_due', 'cancelled', 'expired')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz,
  white_label_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint business_subscription_entitlement_dates_check
    check (ends_at is null or ends_at > starts_at),
  constraint business_subscription_plan_code_check
    check (length(btrim(plan_code)) between 1 and 50)
);

alter table public.business_subscription_entitlements enable row level security;

drop policy if exists "Business members can read subscription entitlement"
  on public.business_subscription_entitlements;
create policy "Business members can read subscription entitlement"
  on public.business_subscription_entitlements
  for select to authenticated
  using (public.is_business_member(business_id));

-- Deliberately no INSERT, UPDATE, or DELETE policy for authenticated users.
-- Only trusted server-side service-role workflows may change paid entitlements.
revoke insert, update, delete on public.business_subscription_entitlements
  from anon, authenticated;
grant select on public.business_subscription_entitlements to authenticated;
grant all on public.business_subscription_entitlements to service_role;

create table if not exists public.business_branding (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  logo_path text,
  updated_at timestamptz not null default now(),
  constraint business_branding_logo_path_check check (
    logo_path is null or
    logo_path ~ ('^' || business_id::text || '/logo/[A-Za-z0-9._-]+[.](png|jpg|jpeg|webp)$')
  )
);

alter table public.business_branding enable row level security;

drop policy if exists "Business members can read business branding"
  on public.business_branding;
create policy "Business members can read business branding"
  on public.business_branding
  for select to authenticated
  using (public.is_business_member(business_id));

drop policy if exists "Paid business admins can create business branding"
  on public.business_branding;
create policy "Paid business admins can create business branding"
  on public.business_branding
  for insert to authenticated
  with check (
    public.is_business_admin(business_id)
    and exists (
      select 1
      from public.business_subscription_entitlements e
      where e.business_id = business_branding.business_id
        and e.status = 'active'
        and e.white_label_enabled = true
        and e.starts_at <= now()
        and (e.ends_at is null or e.ends_at > now())
    )
  );

drop policy if exists "Paid business admins can update business branding"
  on public.business_branding;
create policy "Business admins can update paid branding or clear expired logos"
  on public.business_branding
  for update to authenticated
  using (
    public.is_business_admin(business_id)
    and (
      logo_path is not null
      or exists (
        select 1
        from public.business_subscription_entitlements e
        where e.business_id = business_branding.business_id
          and e.status = 'active'
          and e.white_label_enabled = true
          and e.starts_at <= now()
          and (e.ends_at is null or e.ends_at > now())
      )
    )
  )
  with check (
    public.is_business_admin(business_id)
    and (
      logo_path is null
      or exists (
        select 1
        from public.business_subscription_entitlements e
        where e.business_id = business_branding.business_id
          and e.status = 'active'
          and e.white_label_enabled = true
          and e.starts_at <= now()
          and (e.ends_at is null or e.ends_at > now())
      )
    )
  );

drop policy if exists "Paid business admins can delete business branding"
  on public.business_branding;

revoke all on public.business_branding from anon;
grant select, insert, update on public.business_branding to authenticated;
grant all on public.business_branding to service_role;

-- Logos are intentionally public-read assets because login and invoices may
-- display them before a customer has an authenticated session. Do not put
-- private customer documents in this bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'business-logos',
  'business-logos',
  true,
  1048576,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Public bucket URLs can be downloaded by anyone who knows the path.
-- Authenticated business admins may list only their own logo objects while
-- the paid entitlement is active. Cleanup is intentionally allowed after
-- expiry, but only inside that business's logo folder.
drop policy if exists "Paid business admins can upload business logos" on storage.objects;
create policy "Paid business admins can upload business logos"
  on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'business-logos'
    and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and (storage.foldername(name))[2] = 'logo'
    and array_length(storage.foldername(name), 1) = 2
    and storage.extension(name) in ('png', 'jpg', 'jpeg', 'webp')
    and public.is_business_admin(((storage.foldername(name))[1])::uuid)
    and exists (
      select 1
      from public.business_subscription_entitlements e
      where e.business_id = ((storage.foldername(name))[1])::uuid
        and e.status = 'active'
        and e.white_label_enabled = true
        and e.starts_at <= now()
        and (e.ends_at is null or e.ends_at > now())
    )
  );

drop policy if exists "Paid business admins can list business logos" on storage.objects;
create policy "Paid business admins can list business logos"
  on storage.objects
  for select to authenticated
  using (
    bucket_id = 'business-logos'
    and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and (storage.foldername(name))[2] = 'logo'
    and array_length(storage.foldername(name), 1) = 2
    and public.is_business_admin(((storage.foldername(name))[1])::uuid)
    and exists (
      select 1
      from public.business_subscription_entitlements e
      where e.business_id = ((storage.foldername(name))[1])::uuid
        and e.status = 'active'
        and e.white_label_enabled = true
        and e.starts_at <= now()
        and (e.ends_at is null or e.ends_at > now())
    )
  );

-- Keep the exact current logo visible to its owner after expiry so the
-- owner can delete the object before clearing its branding reference. This
-- does not grant listing access to unrelated objects in the business folder.
drop policy if exists "Business admins can read their current logo for cleanup" on storage.objects;
create policy "Business admins can read their current logo for cleanup"
  on storage.objects
  for select to authenticated
  using (
    bucket_id = 'business-logos'
    and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
drop policy if exists "Business admins can clean up their business logos" on storage.objects;
create policy "Business admins can clean up their business logos"
  on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'business-logos'
    and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and (storage.foldername(name))[2] = 'logo'
    and array_length(storage.foldername(name), 1) = 2
    and public.is_business_admin(((storage.foldername(name))[1])::uuid)
  );

comment on table public.business_subscription_entitlements is
  'Server-managed subscription entitlements. Browser clients have read-only access; only trusted billing/admin services may grant paid features.';
comment on table public.business_branding is
  'Per-business white-label assets. Non-null logo paths require an active server-managed paid entitlement; business admins may clear an expired logo.';

    and (storage.foldername(name))[2] = 'logo'
    and array_length(storage.foldername(name), 1) = 2
    and public.is_business_admin(((storage.foldername(name))[1])::uuid)
    and exists (
      select 1
      from public.business_branding b
      where b.business_id = ((storage.foldername(name))[1])::uuid
        and b.logo_path = name
    )
  );

drop policy if exists "Paid business admins can delete business logos" on storage.objects;
drop policy if exists "Business admins can clean up their business logos" on storage.objects;
create policy "Business admins can clean up their business logos"
  on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'business-logos'
    and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and (storage.foldername(name))[2] = 'logo'
    and array_length(storage.foldername(name), 1) = 2
    and public.is_business_admin(((storage.foldername(name))[1])::uuid)
  );

comment on table public.business_subscription_entitlements is
  'Server-managed subscription entitlements. Browser clients have read-only access; only trusted billing/admin services may grant paid features.';
comment on table public.business_branding is
  'Per-business white-label assets. Non-null logo paths require an active server-managed paid entitlement; business admins may clear an expired logo.';
