create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create function auth.uid() returns uuid
language sql stable
as $function$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$function$;
grant usage on schema auth to authenticated;

create schema storage;
create table storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);
create table storage.objects (
  id bigint generated always as identity primary key,
  bucket_id text not null,
  name text not null
);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[]
language sql immutable
as $function$
  select case
    when position('/' in name) = 0 then array[]::text[]
    else string_to_array(regexp_replace(name, '/[^/]*$', ''), '/')
  end;
$function$;
create function storage.extension(name text) returns text
language sql immutable
as $function$
  select lower(reverse(split_part(reverse(name), '.', 1)));
$function$;
grant usage on schema storage to authenticated;
grant select, insert, delete on storage.objects to authenticated;
grant usage, select on sequence storage.objects_id_seq to authenticated;
grant usage on schema storage to service_role;
grant select, insert, update, delete on storage.objects to service_role;
grant usage, select on sequence storage.objects_id_seq to service_role;

create table public.businesses (id uuid primary key);
create table public.platform_manual_shop_registry (business_id uuid primary key references public.businesses(id));
create table public.business_subscriptions (
  business_id uuid primary key references public.businesses(id),
  plan_code text not null,
  status text not null,
  current_period_starts_at timestamptz,
  current_period_ends_at timestamptz,
  white_label_enabled boolean not null default false
);
alter table public.business_subscriptions enable row level security;

create table public.fixture_business_members (
  business_id uuid not null,
  user_id uuid not null,
  is_admin boolean not null default false,
  primary key (business_id, user_id)
);

create function public.is_business_member(p_business_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $function$
  select exists (
    select 1 from public.fixture_business_members m
    where m.business_id = p_business_id and m.user_id = auth.uid()
  );
$function$;

create function public.is_business_admin(p_business_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $function$
  select exists (
    select 1 from public.fixture_business_members m
    where m.business_id = p_business_id and m.user_id = auth.uid() and m.is_admin
  );
$function$;

insert into public.businesses (id) values
  ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002');

create policy "Fixture members can read own subscription" on public.business_subscriptions
  for select to authenticated using (public.is_business_member(business_id));
grant select on public.business_subscriptions to authenticated;

insert into public.fixture_business_members (business_id, user_id, is_admin) values
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', true),
  ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', true);