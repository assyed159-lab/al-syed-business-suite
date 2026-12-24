-- Dual shop registration and platform subscription administration.
-- Reuses the existing businesses, business_settings, business_subscriptions and
-- business_subscription_payments tables. Online self-registration keeps its
-- existing auth trigger and defaults to registration_source='online'.

alter table public.businesses
  add column if not exists registration_source text not null default 'online',
  add column if not exists registration_request_id uuid;

alter table public.businesses
  drop constraint if exists businesses_registration_source_check;
alter table public.businesses
  add constraint businesses_registration_source_check
  check (registration_source in ('manual','online'));

create unique index if not exists businesses_registration_request_id_uidx
  on public.businesses(registration_request_id)
  where registration_request_id is not null;

create or replace function public.prevent_business_registration_source_tampering()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if tg_op='INSERT' then
    if coalesce(auth.jwt()->>'role','') <> 'service_role'
       and (coalesce(new.registration_source,'online') <> 'online'
         or new.registration_request_id is not null) then
      raise exception 'Manual shop registration is managed by the platform administrator';
    end if;
    return new;
  end if;

  if (old.registration_source is distinct from new.registration_source
      or old.registration_request_id is distinct from new.registration_request_id)
     and coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'Shop registration source is managed by the platform administrator';
  end if;
  return new;
end;
$function$;

drop trigger if exists businesses_registration_source_immutable
  on public.businesses;
create trigger businesses_registration_source_immutable
before insert or update of registration_source, registration_request_id
on public.businesses
for each row execute function public.prevent_business_registration_source_tampering();

revoke all on function public.prevent_business_registration_source_tampering()
  from public,anon,authenticated;

alter table public.business_settings
  add column if not exists owner_name text,
  add column if not exists registration_notes text;

alter table public.business_subscriptions
  add column if not exists legacy_grandfathered boolean not null default false;

alter table public.business_subscription_payments
  drop constraint if exists business_subscription_payments_payment_method_check;
alter table public.business_subscription_payments
  add constraint business_subscription_payments_payment_method_check
  check (payment_method in ('jazzcash','easypaisa','bank','cash','other'));

alter table public.business_subscription_payments
  add column if not exists activation_email_sent_at timestamptz,
  add column if not exists activation_email_error text;

create table if not exists public.platform_admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  request_id uuid unique,
  actor_user_id uuid not null references auth.users(id),
  action text not null,
  target_business_id uuid references public.businesses(id) on delete set null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint platform_admin_audit_logs_action_length
    check (char_length(action) between 3 and 80)
);

create index if not exists platform_admin_audit_logs_created_idx
  on public.platform_admin_audit_logs(created_at desc);
create index if not exists platform_admin_audit_logs_business_idx
  on public.platform_admin_audit_logs(target_business_id,created_at desc);

alter table public.platform_admin_audit_logs enable row level security;
revoke all on public.platform_admin_audit_logs from public, anon, authenticated, service_role;
-- The service role may read and append audit evidence, but cannot rewrite or erase it.
grant select, insert on public.platform_admin_audit_logs to service_role;

create or replace function public.platform_admin_register_shop_with_group(
  p_request_id uuid,
  p_actor_user_id uuid,
  p_owner_user_id uuid,
  p_shop_name text,
  p_owner_name text,
  p_email text,
  p_mobile text,
  p_address text,
  p_plan_code text,
  p_period_days integer,
  p_payment_method text,
  p_amount_received numeric,
  p_payment_reference text,
  p_registration_notes text default null,
  p_existing_group_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_group_id uuid;
  v_business_id uuid;
  v_branch_id uuid;
  v_payment_id uuid;
  v_existing public.platform_admin_audit_logs%rowtype;
  v_payload_hash text;
  v_now timestamptz := now();
  v_period_end timestamptz;
  v_subscription_status text;
  v_notes text := nullif(pg_catalog.btrim(coalesce(p_registration_notes,'')), '');
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role' then
    raise exception 'Privileged server authorization required';
  end if;
  if p_actor_user_id is null or not exists (
    select 1 from auth.users u
    where u.id=p_actor_user_id
      and coalesce(u.raw_app_meta_data->>'platform_admin','false')='true'
  ) then
    raise exception 'Super Admin access required';
  end if;
  if p_request_id is null or p_owner_user_id is null then
    raise exception 'Registration request and owner account are required';
  end if;

  p_shop_name := pg_catalog.btrim(coalesce(p_shop_name,''));
  p_owner_name := pg_catalog.btrim(coalesce(p_owner_name,''));
  p_email := pg_catalog.lower(pg_catalog.btrim(coalesce(p_email,'')));
  p_mobile := pg_catalog.btrim(coalesce(p_mobile,''));
  p_address := pg_catalog.btrim(coalesce(p_address,''));
  p_payment_reference := pg_catalog.btrim(coalesce(p_payment_reference,''));

  if pg_catalog.char_length(p_shop_name) not between 2 and 120
     or pg_catalog.char_length(p_owner_name) not between 2 and 120
     or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
     or pg_catalog.char_length(p_mobile) not between 7 and 30
     or pg_catalog.char_length(p_address) not between 3 and 500 then
    raise exception 'Shop, owner, email, mobile and address details are required and must be valid';
  end if;
  if p_plan_code is null or p_plan_code not in ('trial','basic','pro') then
    raise exception 'Choose a valid 14-day trial, Basic or Pro plan';
  end if;
  if p_plan_code='trial' then
    if p_period_days is distinct from 14
       or coalesce(p_amount_received,0)<>0
       or nullif(pg_catalog.lower(pg_catalog.btrim(coalesce(p_payment_method,''))),'') is not null
       or p_payment_reference<>'' then
      raise exception 'Free trial registration must be exactly 14 days and cannot record a payment';
    end if;
  else
    if p_period_days is null or p_period_days < 1 or p_period_days > 3660 then
      raise exception 'Subscription duration must be between 1 and 3660 days';
    end if;
    if p_payment_method is null or p_payment_method not in ('cash','jazzcash','easypaisa','bank','other') then
      raise exception 'Payment method must be Cash, JazzCash, Easypaisa, Bank Transfer or Other';
    end if;
    if p_amount_received is null or p_amount_received <= 0 or p_amount_received > 9999999999.99 then
      raise exception 'Enter a valid amount received in PKR';
    end if;
    if pg_catalog.char_length(p_payment_reference) not between 4 and 120 then
      raise exception 'Payment reference must be 4 to 120 characters';
    end if;
  end if;
  if pg_catalog.char_length(coalesce(v_notes,'')) > 1000 then
    raise exception 'Registration notes must be 1000 characters or fewer';
  end if;

  -- Hash a structured JSON array so user-controlled delimiters cannot
  -- make two different registration payloads compare equal on retry.
  v_payload_hash := pg_catalog.md5(pg_catalog.jsonb_build_array(
    p_owner_user_id,p_shop_name,p_owner_name,p_email,p_mobile,p_address,
    p_plan_code,p_period_days,p_payment_method,p_amount_received,
    p_payment_reference,v_notes,p_existing_group_id
  )::text);

  select * into v_existing
  from public.platform_admin_audit_logs
  where request_id=p_request_id and action='manual_shop_registered';

  if found then
    if v_existing.actor_user_id<>p_actor_user_id
       or v_existing.details->>'payload_hash' is distinct from v_payload_hash then
      raise exception 'Registration request ID was already used with different details';
    end if;
    return v_existing.details || jsonb_build_object('success',true,'replayed',true);
  end if;

  if p_existing_group_id is null then
    if not exists (
      select 1 from auth.users u
      where u.id=p_owner_user_id
        and pg_catalog.lower(coalesce(u.email,''))=p_email
        and u.raw_user_meta_data->>'onboarding_type'='manual_shop_owner'
        and u.raw_user_meta_data->>'manual_registration_request_id'=p_request_id::text
    ) then
      raise exception 'A matching secure owner invitation must exist before shop provisioning';
    end if;
  elsif not exists (
    select 1
    from auth.users u
    join public.business_group_members gm on gm.user_id=u.id
    where u.id=p_owner_user_id
      and pg_catalog.lower(coalesce(u.email,''))=p_email
      and gm.group_id=p_existing_group_id
      and gm.role='owner'
  ) then
    raise exception 'Existing owner must belong to the selected business group';
  end if;

  if exists(select 1 from public.businesses b where b.registration_request_id=p_request_id) then
    raise exception 'Registration request is already attached to a shop';
  end if;

  if p_existing_group_id is null then
    insert into public.business_groups(name)
    values ('Al Syed Group')
    returning id into v_group_id;

    insert into public.business_group_members(group_id,user_id,role)
    values (v_group_id,p_owner_user_id,'owner');
  else
    v_group_id := p_existing_group_id;
  end if;

  insert into public.businesses(name,group_id,registration_source,registration_request_id)
  values (p_shop_name,v_group_id,'manual',p_request_id)
  returning id into v_business_id;

  insert into public.business_members(business_id,user_id,role)
  values (v_business_id,p_owner_user_id,'admin');

  insert into public.branches(business_id,name,code,is_default,is_active)
  values (v_business_id,'Main Branch','MAIN',true,true)
  returning id into v_branch_id;

  insert into public.business_settings(
    business_id,business_name,owner_name,phone,address,currency,date_format,
    invoice_footer,receipt_message,registration_notes
  ) values (
    v_business_id,p_shop_name,p_owner_name,p_mobile,p_address,'PKR','DD/MM/YYYY',
    'Thank you for shopping with us.','Thank you for your purchase.',v_notes
  );

  v_period_end := v_now + pg_catalog.make_interval(days=>p_period_days);
  v_subscription_status := case when p_plan_code='trial' then 'trialing' else 'active' end;

  insert into public.business_subscriptions(
    business_id,plan_code,status,trial_started_at,trial_ends_at,
    current_period_starts_at,current_period_ends_at,max_devices
  ) values (
    v_business_id,p_plan_code,v_subscription_status,
    case when p_plan_code='trial' then v_now else null end,
    case when p_plan_code='trial' then v_period_end else v_now end,
    v_now,v_period_end,1
  );

  if p_plan_code<>'trial' then
    insert into public.business_subscription_payments(
      business_id,requested_plan,amount,currency,payment_method,payment_reference,
      payer_note,status,submitted_by,reviewed_by,reviewed_at,admin_note
    ) values (
      v_business_id,p_plan_code,p_amount_received,'PKR',p_payment_method,p_payment_reference,
      pg_catalog.left(v_notes,500),'approved',p_actor_user_id,p_actor_user_id,v_now,pg_catalog.left(v_notes,500)
    ) returning id into v_payment_id;
  end if;

  insert into public.platform_admin_audit_logs(
    request_id,actor_user_id,action,target_business_id,details
  ) values (
    p_request_id,p_actor_user_id,'manual_shop_registered',v_business_id,
    jsonb_build_object(
      'payload_hash',v_payload_hash,'business_id',v_business_id,
      'group_id',v_group_id,'owner_user_id',p_owner_user_id,
      'owner_email',p_email,'shop_name',p_shop_name,'owner_name',p_owner_name,
      'mobile',p_mobile,'address',p_address,'registration_notes',v_notes,
      'registration_source','manual','plan_code',p_plan_code,'status','active',
      'period_days',p_period_days,'payment_method',p_payment_method,
      'amount_received',p_amount_received,'payment_reference',p_payment_reference,
      'payment_id',v_payment_id,'branch_id',v_branch_id,'period_starts_at',v_now,
      'period_ends_at',v_now+pg_catalog.make_interval(days=>p_period_days)
    )
  );

  return jsonb_build_object(
    'success',true,'replayed',false,'business_id',v_business_id,
    'group_id',v_group_id,'branch_id',v_branch_id,'payment_id',v_payment_id,
    'registration_source','manual','plan_code',p_plan_code,
    'status',v_subscription_status,'period_starts_at',v_now,
    'period_ends_at',v_period_end
  );
end;
$function$;

create or replace function public.platform_admin_list_shops(p_actor_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_result jsonb;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role'
     or p_actor_user_id is null
     or not exists(select 1 from auth.users u where u.id=p_actor_user_id
       and coalesce(u.raw_app_meta_data->>'platform_admin','false')='true') then
    raise exception 'Super Admin access required';
  end if;

  select coalesce(jsonb_agg(shop_row order by created_at desc),'[]'::jsonb)
  into v_result
  from (
    select b.created_at,
      jsonb_build_object(
        'business_id',b.id,'group_id',b.group_id,'shop_name',b.name,'registration_source',b.registration_source,
        'created_at',b.created_at,'owner_user_id',owner_row.user_id,
        'owner_name',coalesce(bs.owner_name,owner_row.full_name,''),
        'owner_email',coalesce(owner_row.email,''),
        'owner_email_confirmed_at',owner_row.email_confirmed_at,
        'invitation_pending',coalesce((b.registration_source='manual' and owner_row.email_confirmed_at is null and owner_row.manual_shop_setup_completed is not true),false),
        'mobile',coalesce(bs.phone,''),'address',coalesce(bs.address,''),
        'registration_notes',coalesce(bs.registration_notes,''),
        'plan_code',coalesce(sub.plan_code,'legacy'),'subscription_status',coalesce(sub.status,'legacy_active'),
        'trial_ends_at',sub.trial_ends_at,
        'current_period_starts_at',sub.current_period_starts_at,
        'current_period_ends_at',sub.current_period_ends_at,
        'max_devices',sub.max_devices,
        'payments',coalesce((
          select jsonb_agg(jsonb_build_object(
            'id',pay.id,'requested_plan',pay.requested_plan,'amount',pay.amount,
            'currency',pay.currency,'payment_method',pay.payment_method,
            'payment_reference',pay.payment_reference,'status',pay.status,
            'payer_note',pay.payer_note,'admin_note',pay.admin_note,
            'activation_email_sent_at',pay.activation_email_sent_at,
            'activation_email_error',pay.activation_email_error,
            'created_at',pay.created_at,'reviewed_at',pay.reviewed_at
          ) order by pay.created_at desc)
          from public.business_subscription_payments pay
          where pay.business_id=b.id
        ),'[]'::jsonb)
      ) as shop_row
    from public.businesses b
    left join public.business_settings bs on bs.business_id=b.id
    left join public.business_subscriptions sub on sub.business_id=b.id
    left join lateral (
      select bm.user_id,
        u.email,
        u.email_confirmed_at,
        u.last_sign_in_at,
        coalesce(u.raw_user_meta_data->>'manual_shop_setup_completed','false')='true' as manual_shop_setup_completed,
        u.raw_user_meta_data->>'full_name' as full_name
      from public.business_members bm
      left join auth.users u on u.id=bm.user_id
      where bm.business_id=b.id and bm.role='admin'
      order by bm.created_at asc nulls last
      limit 1
    ) owner_row on true
  ) shops;
  return v_result;
end;
$function$;

create or replace function public.platform_admin_manage_shop_subscription(
  p_request_id uuid,
  p_actor_user_id uuid,
  p_business_id uuid,
  p_action text,
  p_plan_code text default null,
  p_period_days integer default null,
  p_max_devices integer default null,
  p_amount numeric default null,
  p_payment_method text default null,
  p_payment_reference text default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_sub public.business_subscriptions%rowtype;
  v_payment_id uuid;
  v_period_start timestamptz;
  v_period_end timestamptz;
  v_action text := pg_catalog.lower(pg_catalog.btrim(coalesce(p_action,'')));
  v_note text := nullif(pg_catalog.btrim(coalesce(p_note,'')),'');
  v_reference text := pg_catalog.btrim(coalesce(p_payment_reference,''));
  v_existing public.platform_admin_audit_logs%rowtype;
  v_payload_hash text;
  v_audit_details jsonb;
begin
  if coalesce(auth.jwt()->>'role','') <> 'service_role'
     or p_actor_user_id is null
     or not exists(select 1 from auth.users u where u.id=p_actor_user_id
       and coalesce(u.raw_app_meta_data->>'platform_admin','false')='true') then
    raise exception 'Super Admin access required';
  end if;
  if p_request_id is null or p_business_id is null then
    raise exception 'Request and shop identifiers are required';
  end if;
  if v_action not in ('renew','record_payment','change_plan','suspend','activate') then
    raise exception 'Unsupported shop management action';
  end if;
  if pg_catalog.char_length(coalesce(v_note,''))>500 then
    raise exception 'Admin note must be 500 characters or fewer';
  end if;

  -- Hash a structured JSON array so delimiters inside admin-controlled
  -- payment references and notes cannot make different actions compare equal.
  v_payload_hash := pg_catalog.md5(pg_catalog.jsonb_build_array(
    p_business_id,v_action,p_plan_code,p_period_days,p_max_devices,p_amount,
    p_payment_method,v_reference,v_note
  )::text);

  select * into v_existing from public.platform_admin_audit_logs
  where request_id=p_request_id;
  if found then
    if v_existing.actor_user_id<>p_actor_user_id
       or v_existing.target_business_id<>p_business_id
       or v_existing.details->>'payload_hash' is distinct from v_payload_hash then
      raise exception 'Admin action request ID was already used with different details';
    end if;
    return v_existing.details || jsonb_build_object('success',true,'replayed',true);
  end if;

  select * into v_sub
  from public.business_subscriptions
  where business_id=p_business_id
  for update;

  if not found then
    if v_action='suspend' then
      -- A business without a subscription row is a grandfathered legacy shop.
      -- Create an expired marker so entitlement guards suspend it; activation
      -- later removes this marker and restores its original grandfathered state.
      insert into public.business_subscriptions(
        business_id,plan_code,status,trial_started_at,trial_ends_at,
        current_period_starts_at,current_period_ends_at,max_devices,legacy_grandfathered
      ) values (
        p_business_id,'trial','suspended',now()-interval '1 second',now(),
        null,null,1,true
      ) returning * into v_sub;
    elsif v_action not in ('renew','activate','record_payment') then
      raise exception 'Shop has no subscription record. Renew the shop before changing its plan';
    end if;
  end if;

  if v_action='record_payment' and (p_plan_code is null or p_plan_code not in ('basic','pro')) then
    raise exception 'Choose the paid plan this offline payment belongs to';
  end if;
  if v_action='change_plan' and (coalesce(v_sub.legacy_grandfathered,false)
      or v_sub.plan_code not in ('basic','pro')) then
    raise exception 'Renew the shop onto a paid plan before changing its plan';
  end if;

  if v_action in ('renew','record_payment') then
    if p_amount is null or p_amount<=0 or p_amount>9999999999.99 then
      raise exception 'Enter a valid payment amount in PKR';
    end if;
    if p_payment_method is null or p_payment_method not in ('cash','jazzcash','easypaisa','bank','other') then
      raise exception 'Payment method must be Cash, JazzCash, Easypaisa, Bank Transfer or Other';
    end if;
    if pg_catalog.char_length(v_reference) not between 4 and 120 then
      raise exception 'Payment reference must be 4 to 120 characters';
    end if;
  end if;

  if v_action='renew' then
    if p_plan_code is null or p_plan_code not in ('basic','pro') or p_period_days is null
       or p_period_days<1 or p_period_days>3660 then
      raise exception 'Renewal requires a valid plan and duration between 1 and 3660 days';
    end if;
    if p_max_devices is not null and (p_max_devices<1 or p_max_devices>100) then
      raise exception 'Device limit must be between 1 and 100';
    end if;
    v_period_start := greatest(now(),coalesce(v_sub.current_period_ends_at,now()));
    v_period_end := v_period_start+pg_catalog.make_interval(days=>p_period_days);
  end if;

  if v_action='record_payment' or v_action='renew' then
    insert into public.business_subscription_payments(
      business_id,requested_plan,amount,currency,payment_method,payment_reference,
      payer_note,status,submitted_by,reviewed_by,reviewed_at,admin_note
    ) values (
      p_business_id,
      case when v_action in ('renew','record_payment') and p_plan_code is not null
        then p_plan_code else v_sub.plan_code end,
      p_amount,'PKR',p_payment_method,v_reference,v_note,'approved',
      p_actor_user_id,p_actor_user_id,now(),v_note
    ) returning id into v_payment_id;
  end if;

  if v_action='renew' then
    if v_sub.business_id is null then
      insert into public.business_subscriptions(
        business_id,plan_code,status,trial_started_at,trial_ends_at,
        current_period_starts_at,current_period_ends_at,max_devices,legacy_grandfathered
      ) values (
        p_business_id,p_plan_code,'active',v_period_start,v_period_end,
        v_period_start,v_period_end,coalesce(p_max_devices,1),false
      );
    else
      update public.business_subscriptions
      set plan_code=p_plan_code,status='active',
          current_period_starts_at=v_period_start,current_period_ends_at=v_period_end,
          max_devices=coalesce(p_max_devices,max_devices),legacy_grandfathered=false,updated_at=now()
      where business_id=p_business_id;
    end if;
  elsif v_action='change_plan' then
    if p_plan_code is null or p_plan_code not in ('basic','pro') then raise exception 'Choose Basic or Pro plan'; end if;
    update public.business_subscriptions
    set plan_code=p_plan_code,updated_at=now()
    where business_id=p_business_id;
  elsif v_action='suspend' then
    update public.business_subscriptions set status='suspended',updated_at=now()
    where business_id=p_business_id;
  elsif v_action='activate' then
    if v_sub.business_id is null then
      -- No row means the legacy shop is already grandfathered and active.
      null;
    elsif v_sub.legacy_grandfathered then
      delete from public.business_subscriptions where business_id=p_business_id;
    elsif v_sub.current_period_ends_at>now() then
      update public.business_subscriptions set status='active',updated_at=now()
      where business_id=p_business_id;
    elsif v_sub.status='trialing' and v_sub.trial_ends_at>now() then
      update public.business_subscriptions set status='trialing',updated_at=now()
      where business_id=p_business_id;
    else
      raise exception 'Subscription period has expired. Record payment and renew the shop first';
    end if;
  end if;

  v_audit_details := jsonb_build_object(
    'payload_hash',v_payload_hash,'action',v_action,'business_id',p_business_id,
    'plan_code',coalesce(p_plan_code,v_sub.plan_code),'payment_id',v_payment_id,
    'amount',p_amount,'payment_method',p_payment_method,'payment_reference',v_reference,
    'max_devices',coalesce(p_max_devices,v_sub.max_devices,1),
    'status',case when v_action='suspend' then 'suspended'
      when v_action='activate' and v_sub.legacy_grandfathered then 'legacy_active'
      when v_action='activate' and v_sub.business_id is null then 'legacy_active'
      when v_action='activate' then coalesce(v_sub.status,'active')
      when v_action='renew' then 'active'
      else v_sub.status end,
    'legacy_grandfathered',coalesce(v_sub.legacy_grandfathered,false),
    'period_starts_at',v_period_start,'period_ends_at',v_period_end,'note',v_note
  );
  insert into public.platform_admin_audit_logs(
    request_id,actor_user_id,action,target_business_id,details
  ) values (
    p_request_id,p_actor_user_id,'shop_'||v_action,p_business_id,v_audit_details
  );

  return v_audit_details || jsonb_build_object('success',true,'replayed',false);
end;
$function$;

-- Compatibility wrapper for the first single-group registration RPC.
-- New onboarding clients use platform_admin_register_shop_with_group so they can
-- explicitly attach another shop to an existing owner's group.
create or replace function public.platform_admin_register_shop(
  p_request_id uuid,
  p_actor_user_id uuid,
  p_owner_user_id uuid,
  p_shop_name text,
  p_owner_name text,
  p_email text,
  p_mobile text,
  p_address text,
  p_plan_code text,
  p_period_days integer,
  p_payment_method text,
  p_amount_received numeric,
  p_payment_reference text,
  p_registration_notes text default null
)
returns jsonb
language sql
security definer
set search_path = ''
as $function$
  select public.platform_admin_register_shop_with_group(
    p_request_id,p_actor_user_id,p_owner_user_id,p_shop_name,p_owner_name,
    p_email,p_mobile,p_address,p_plan_code,p_period_days,p_payment_method,
    p_amount_received,p_payment_reference,p_registration_notes,null
  );
$function$;

revoke all on function public.platform_admin_register_shop_with_group(uuid,uuid,uuid,text,text,text,text,text,text,integer,text,numeric,text,text,uuid)
  from public,anon,authenticated;
grant execute on function public.platform_admin_register_shop_with_group(uuid,uuid,uuid,text,text,text,text,text,text,integer,text,numeric,text,text,uuid)
  to service_role;

revoke all on function public.platform_admin_register_shop(uuid,uuid,uuid,text,text,text,text,text,text,integer,text,numeric,text,text)
  from public,anon,authenticated;
grant execute on function public.platform_admin_register_shop(uuid,uuid,uuid,text,text,text,text,text,text,integer,text,numeric,text,text)
  to service_role;

revoke all on function public.platform_admin_list_shops(uuid) from public,anon,authenticated;
grant execute on function public.platform_admin_list_shops(uuid) to service_role;

revoke all on function public.platform_admin_manage_shop_subscription(uuid,uuid,uuid,text,text,integer,integer,numeric,text,text,text)
  from public,anon,authenticated;
grant execute on function public.platform_admin_manage_shop_subscription(uuid,uuid,uuid,text,text,integer,integer,numeric,text,text,text)
  to service_role;

comment on table public.platform_admin_audit_logs is
  'Append-only audit evidence for Super Admin shop registration, offline payments and subscription administration. Service-role only.';
