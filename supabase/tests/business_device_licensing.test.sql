-- Verify per-business device slots, role checks, and entitlement expiry.
begin;

insert into auth.users(id,raw_user_meta_data,email_confirmed_at) values
 ('70000000-0000-4000-8000-000000000001','{}',now()),
 ('70000000-0000-4000-8000-000000000002','{}',now());
insert into public.business_groups(id,name)
values ('70000000-0000-4000-8000-000000000001','Device Test Group');
insert into public.businesses(id,name,group_id) values
 ('70000000-0000-4000-8000-000000000001','Device Active Trial','70000000-0000-4000-8000-000000000001'),
 ('70000000-0000-4000-8000-000000000002','Device Expired Trial','70000000-0000-4000-8000-000000000001'),
 ('70000000-0000-4000-8000-000000000003','Device Expired Paid','70000000-0000-4000-8000-000000000001'),
 ('70000000-0000-4000-8000-000000000004','Device Missing Subscription','70000000-0000-4000-8000-000000000001');
insert into public.business_members(business_id,user_id,role)
select b.id,'70000000-0000-4000-8000-000000000001','admin'
from public.businesses b where b.group_id='70000000-0000-4000-8000-000000000001';
insert into public.business_members(business_id,user_id,role)
select b.id,'70000000-0000-4000-8000-000000000002','staff'
from public.businesses b where b.group_id='70000000-0000-4000-8000-000000000001';
insert into public.business_members(business_id,user_id,role)
values ('60000000-0000-4000-8000-000000000001','70000000-0000-4000-8000-000000000001','admin');

insert into public.business_subscriptions(
 business_id,plan_code,status,trial_started_at,trial_ends_at,max_devices,current_period_ends_at
) values
 ('70000000-0000-4000-8000-000000000001','trial','trialing',now()-interval '1 day',now()+interval '1 day',1,null),
 ('70000000-0000-4000-8000-000000000002','trial','trialing',now()-interval '15 days',now()-interval '1 day',1,null),
 ('70000000-0000-4000-8000-000000000003','basic','active',now()-interval '15 days',now()-interval '1 day',1,now()-interval '1 second');

-- Seed a previously activated device on an expired account to prove recovery deactivation remains available.
insert into public.business_device_activations(
 business_id,device_id,device_name,activated_by,is_active
) values (
 '70000000-0000-4000-8000-000000000002',
 '71000000-0000-4000-8000-000000000001',
 'Expired device','70000000-0000-4000-8000-000000000001',true
);

select set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',true);
set local role authenticated;
do $$
declare v_result jsonb; v_blocked boolean;
begin
  v_result := public.activate_business_device(
    '70000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000010',
    'Owner laptop'
  );
  if coalesce((v_result->>'licensed')::boolean,false) is not true then
    raise exception 'Owner device was not activated';
  end if;
  v_result := public.activate_business_device(
    '70000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000010',
    'Owner laptop'
  );
  if coalesce((v_result->>'reused')::boolean,false) is not true then
    raise exception 'Existing active device was not reused';
  end if;

  v_blocked := false;
  begin
    perform public.activate_business_device(
      '70000000-0000-4000-8000-000000000001',
      '71000000-0000-4000-8000-000000000011',
      'Second laptop'
    );
  exception when sqlstate 'P0001' then v_blocked := true;
  end;
  if not v_blocked then raise exception 'Device limit did not block a second device'; end if;

  v_result := public.deactivate_business_device(
    '70000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000010'
  );
  if coalesce((v_result->>'deactivated')::boolean,false) is not true then
    raise exception 'Owner could not deactivate an old device';
  end if;
  v_result := public.activate_business_device(
    '70000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000011',
    'Replacement laptop'
  );
  if coalesce((v_result->>'licensed')::boolean,false) is not true then
    raise exception 'Available device slot was not reusable';
  end if;

  v_blocked := false;
  begin
    perform public.activate_business_device(
      '70000000-0000-4000-8000-000000000002',
      '71000000-0000-4000-8000-000000000012',
      'Expired trial device'
    );
  exception when sqlstate 'P0001' then v_blocked := true;
  end;
  if not v_blocked then raise exception 'Expired trial device activation was accepted'; end if;

  v_blocked := false;
  begin
    perform public.activate_business_device(
      '70000000-0000-4000-8000-000000000003',
      '71000000-0000-4000-8000-000000000013',
      'Expired paid device'
    );
  exception when sqlstate 'P0001' then v_blocked := true;
  end;
  if not v_blocked then raise exception 'Expired paid device activation was accepted'; end if;

  v_blocked := false;
  begin
    perform public.activate_business_device(
      '70000000-0000-4000-8000-000000000004',
      '71000000-0000-4000-8000-000000000014',
      'Missing subscription device'
    );
  exception when sqlstate 'P0001' then v_blocked := true;
  end;
  if not v_blocked then raise exception 'Missing subscription device activation was accepted'; end if;

  v_result := public.activate_business_device(
    '60000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000015',
    'Legacy shop device'
  );
  if coalesce((v_result->>'licensed')::boolean,false) is not true then
    raise exception 'Grandfathered legacy business could not activate a device';
  end if;
end $$;

-- A staff member may reuse an active installation, but cannot register a new one.
select set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000002',true);
do $$
declare v_result jsonb; v_blocked boolean;
begin
  v_result := public.activate_business_device(
    '70000000-0000-4000-8000-000000000001',
    '71000000-0000-4000-8000-000000000011',
    'Replacement laptop'
  );
  if coalesce((v_result->>'reused')::boolean,false) is not true then
    raise exception 'Staff could not reuse an already licensed device';
  end if;
  v_blocked := false;
  begin
    perform public.activate_business_device(
      '70000000-0000-4000-8000-000000000001',
      '71000000-0000-4000-8000-000000000016',
      'Staff new device'
    );
  exception when insufficient_privilege then v_blocked := true;
  end;
  if not v_blocked then raise exception 'Staff unexpectedly activated a new device'; end if;
  if (select count(*) from public.business_device_activations) <> 0 then
    raise exception 'Staff unexpectedly read device activation inventory';
  end if;
end $$;

-- Deactivation remains available after expiry so an owner can recover a slot.
select set_config('request.jwt.claim.sub','70000000-0000-4000-8000-000000000001',true);
do $$
declare v_result jsonb;
begin
  v_result := public.deactivate_business_device(
    '70000000-0000-4000-8000-000000000002',
    '71000000-0000-4000-8000-000000000001'
  );
  if coalesce((v_result->>'deactivated')::boolean,false) is not true then
    raise exception 'Expired account device could not be deactivated';
  end if;
end $$;
rollback;
